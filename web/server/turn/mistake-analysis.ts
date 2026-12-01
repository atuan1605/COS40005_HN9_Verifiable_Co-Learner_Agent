import type { MistakeAnalysis } from '../../shared/mistake-analysis'
import type { ActivityEvent, ActivityRecorder } from '../activity-recorder'
import { submissionCheckForResult, type CoLearner, type CoLearnerContext, type TeacherContext } from '../agents'
import type { Exercise, QuizQuestion } from '../course'
import type { ModelTokenUsage, StructuredModelResult } from '../language-model'
import type { MistakeAnalysisRun, MistakeAnalysisStore, MistakeAnalysisTarget } from '../storage/mistake-analysis-store'
import type { SubmissionStore } from '../storage/submission-store'
import { checkMistakeAnalysis, type DiagnosticActivity, type DiagnosticMessage, type MistakeAnalysisVerdict } from '../verify-shield'

const timeoutMs = 5_000
const storageTimeoutMs = 1_000

export type ActivityAnalysis =
  | { proof: Extract<DiagnosticActivity, { source: 'run' }>, error: Extract<CoLearnerContext, { source: 'run' }>['error'] }
  | { proof: Extract<DiagnosticActivity, { source: 'quiz_answer' }>, question: QuizQuestion }

export interface ChatAnalysis {
  message: DiagnosticMessage
  time: string
  text: string
}

type AnalysisEvidence = { evidenceRef: string, submissions: SubmissionStore } | ActivityAnalysis | ChatAnalysis
type VerificationScope = Parameters<typeof checkMistakeAnalysis>[1]

interface PreparedAnalysis {
  evidence: VerificationScope['evidence']
  prompt: CoLearnerContext
  target: MistakeAnalysisTarget
  quizAnswer?: VerificationScope['quizAnswer']
}

// Use what the student wrote in this message, excluding the editor and quote.
export function chatWork(text: string): boolean {
  const pythonLine = /^[ \t]*(?:def\s+[A-Za-z_]\w*\s*\(|(?:for\s+\w+\s+in|while|if)\s+[^\n]+:[ \t]*$|(?:print|input)\s*\(|[A-Za-z_]\w*\s*=(?!=)\s*\S|(?:from\s+\w+(?:\.\w+)*\s+)?import\s+\w+|return[ \t]+(?:\S+|[^\n]+[+*/-][^\n]+)[ \t]*$)/m
  const inlineAnswer = /^(?:here is my code:\s*)?\x60([^\x60\r\n]+)\x60[.]?$/i.exec(text.trim())
  return /\x60{3}(?:python|py)[ \t]*\r?\n\s*[^\x60\s]/i.test(text)
    || pythonLine.test(text)
    || (inlineAnswer !== null && pythonLine.test(inlineAnswer[1] ?? ''))
    || /(?:^|[^\p{L}\p{N}_])(?:(?:my|the) (?:answer|solution) (?:is|would be)|(?:my )?answer\s*:|đáp án (?:của mình là|của em là|là))\s*\S/iu.test(text)
    || /^(?:i think )?it (?:prints|returns|evaluates to)\s+[^?]+$/i.test(text)
    || /\b(?:i (?:choose|chose|pick)|(?:em|mình|tôi) chọn)\s+(?:option\s+|đáp án\s+)?[A-D](?:[.!?,]|$)/iu.test(text)
}

export async function recordDiagnosticActivity(activity: ActivityRecorder | undefined, event: ActivityEvent) {
  if (!activity) return
  const write = await callWithin(storageTimeoutMs, signal => activity.record(event, signal))
  if (write.status === 'ok') return write.value
  console.error('Could not store the activity for Co-learner analysis.')
  return null
}

export async function analyseTurnEvidence(request: {
  turnId: string
  studentId: string
  courseId: string
  exercise: Exercise
  context: Pick<TeacherContext, 'moduleId' | 'learningPattern'>
  evidence: AnalysisEvidence
  coLearner: CoLearner
  analysisRuns: MistakeAnalysisStore
  // Writes the VerifyShield's ruling on this analysis to the decision log. Not called when the model
  // timed out or failed, since there was nothing to rule on.
  recordDecision?: (verdict: MistakeAnalysisVerdict) => Promise<void>
}): Promise<MistakeAnalysis | null> {
  const { context, exercise, studentId, courseId } = request
  const weakSpotCount = context.learningPattern.weakSpots.find(spot => spot.moduleId === context.moduleId)?.count ?? null
  const target = { studentId, courseId, moduleId: context.moduleId, exercise, weakSpotCount }
  const prepared = 'submissions' in request.evidence
    ? await submissionEvidence(request.evidence, target)
    : 'message' in request.evidence
      ? chatEvidence(request.evidence, target)
      : activityEvidence(request.evidence, target)
  if (!prepared) return null
  const { evidence, prompt } = prepared
  const started = Date.now()
  const model = await callWithin<StructuredModelResult>(timeoutMs, signal => request.coLearner.analyse(prompt, signal))
  const modelMs = Date.now() - started
  const checking = Date.now()
  const verdict = model.status === 'ok' ? checkMistakeAnalysis(model.value.output, {
    studentId, courseId, moduleId: context.moduleId, exerciseId: exercise.id, questionId: prepared.target.questionId, evidence,
    referenceSolution: exercise.referenceSolution,
    quizAnswer: prepared.quizAnswer,
  }) : null
  const outcome: MistakeAnalysisRun['outcome'] = model.status === 'timeout' ? 'timeout' : verdict?.analysis ? 'ok' : 'blocked'
  const tokens: ModelTokenUsage = model.status === 'ok' ? model.value.tokens : { input: null, output: null }
  const run: MistakeAnalysisRun = {
    turnId: request.turnId, studentId, courseId,
    moduleId: context.moduleId, evidenceRef: evidence.id, ...prepared.target,
    startedAt: new Date(started).toISOString(), modelMs, verificationMs: Date.now() - checking,
    tokens, outcome, verdict: verdict?.decision ?? null, analysis: verdict?.analysis ?? null,
    rawOutput: model.status === 'ok' ? rawOutputOf(model.value) : null,
  }
  if (verdict && request.recordDecision) {
    try {
      await request.recordDecision(verdict)
    }
    catch {
      console.error('Could not store the Co-learner decision.')
    }
  }
  const write = await callWithin(storageTimeoutMs, signal => request.analysisRuns.record(run, signal))
  if (write.status !== 'ok') {
    console.error('Could not store the Co-learner run.')
    return null
  }
  return verdict?.analysis ?? null
}

// The model's own words, before the VerifyShield screened them, kept for staff review. Capped, so a
// runaway reply cannot fill the row.
export const rawOutputLimit = 20_000

function rawOutputOf(result: StructuredModelResult): string | null {
  const text = result.raw ?? (result.output === null || result.output === undefined ? null : JSON.stringify(result.output))
  if (text === null || text === undefined) return null
  return text.length > rawOutputLimit ? text.slice(0, rawOutputLimit) : text
}

function chatEvidence(input: ChatAnalysis, target: AnalysisTarget): PreparedAnalysis | null {
  const { message, text } = input
  if (message.studentId !== target.studentId || message.courseId !== target.courseId
    || message.moduleId !== target.moduleId || message.exerciseId !== target.exercise.id) return null
  return {
    evidence: message,
    prompt: { source: 'student_message', evidenceRef: message.id, exercise: target.exercise.statement, text, weakSpotCount: target.weakSpotCount },
    target: { source: 'student_message', exerciseId: message.exerciseId, evidenceAt: input.time },
  }
}

interface AnalysisTarget {
  studentId: string
  courseId: string
  moduleId: string
  exercise: Exercise
  weakSpotCount: number | null
}

async function submissionEvidence(input: Extract<AnalysisEvidence, { submissions: SubmissionStore }>, target: AnalysisTarget): Promise<PreparedAnalysis | null> {
  const { studentId, moduleId, exercise, weakSpotCount } = target
  const read = await callWithin(storageTimeoutMs, () => input.submissions.read(studentId, input.evidenceRef))
  const evidence = read.status === 'ok' ? read.value : null
  if (!evidence || evidence.id !== input.evidenceRef || evidence.studentId !== studentId
    || evidence.moduleId !== moduleId || evidence.exerciseId !== exercise.id || evidence.outcome !== 'failed') return null
  const failedTests = evidence.results.flatMap((test, index) => {
    if (test.passed) return []
    const feedback = submissionCheckForResult(exercise.tests, test, index)?.feedback
    return [{ name: test.name, expected: test.expected, actual: test.actual.slice(0, 1024), ...(feedback ? { feedback } : {}) }]
  })
  if (failedTests.length === 0) return null
  const prompt: CoLearnerContext = {
    source: 'submission', evidenceRef: evidence.id, exercise: exercise.statement,
    code: evidence.code.slice(0, 16_384), failedTests, weakSpotCount,
  }
  return { evidence, prompt, target: { source: 'submission', exerciseId: evidence.exerciseId } }
}

// Only the turn can create this proof, once the owned activity row was inserted.
function activityEvidence(input: ActivityAnalysis, target: AnalysisTarget): PreparedAnalysis | null {
  const { proof } = input
  if (proof.studentId !== target.studentId || proof.courseId !== target.courseId || proof.moduleId !== target.moduleId) return null
  const shared = { evidenceRef: proof.id, weakSpotCount: target.weakSpotCount }
  if ('error' in input) {
    if (input.proof.exerciseId !== target.exercise.id) return null
    return {
      evidence: proof,
      prompt: { ...shared, source: 'run', exercise: target.exercise.statement, error: input.error },
      target: { source: 'run', exerciseId: input.proof.exerciseId },
    }
  }
  const { question } = input
  const { choice, questionId } = input.proof
  const answer = question.choices[choice]
  if (question.id !== questionId || choice === question.correctIndex || answer === undefined) return null
  const feedback = question.choiceFeedback?.[choice as 0 | 1 | 2 | 3]
  return {
    evidence: proof,
    prompt: { ...shared, source: 'quiz_answer', quiz: { questionId, prompt: question.prompt, choice, answer, feedback } },
    target: { source: 'quiz_answer', exerciseId: null, questionId },
    quizAnswer: { text: question.choices[question.correctIndex], index: question.correctIndex },
  }
}

type BoundedResult<T> = { status: 'ok', value: T } | { status: 'timeout' } | { status: 'failed' }

async function callWithin<T>(milliseconds: number, run: (signal: AbortSignal) => Promise<T>): Promise<BoundedResult<T>> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      new Promise<BoundedResult<T>>(resolve => {
        timer = setTimeout(() => {
          resolve({ status: 'timeout' })
          controller.abort()
        }, milliseconds)
      }),
      Promise.resolve().then(() => run(controller.signal)).then(value => ({ status: 'ok', value }) as const),
    ])
  }
  catch {
    return { status: 'failed' }
  }
  finally {
    clearTimeout(timer)
  }
}
