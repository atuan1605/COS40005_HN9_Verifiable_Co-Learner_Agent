import type { MistakeAnalysis } from '../../shared/mistake-analysis'
import type { ActivityEvent, ActivityRecorder } from '../activity-recorder'
import { submissionCheckForResult, type CoLearner, type CoLearnerContext, type TeacherContext } from '../agents'
import type { Exercise, QuizQuestion } from '../course'
import type { ModelTokenUsage, StructuredModelResult } from '../language-model'
import type { MistakeAnalysisRun, MistakeAnalysisStore } from '../storage/mistake-analysis-store'
import type { SubmissionStore } from '../storage/submission-store'
import { checkMistakeAnalysis, type DiagnosticActivity } from '../verify-shield'

const timeoutMs = 5_000
const storageTimeoutMs = 1_000

export type ActivityAnalysis =
  | { proof: Extract<DiagnosticActivity, { source: 'run' }>, error: Extract<CoLearnerContext, { source: 'run' }>['error'] }
  | { proof: Extract<DiagnosticActivity, { source: 'quiz_answer' }>, question: QuizQuestion }

type AnalysisEvidence = { evidenceRef: string, submissions: SubmissionStore } | ActivityAnalysis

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
  context: TeacherContext
  evidence: AnalysisEvidence
  coLearner: CoLearner
  analysisRuns: MistakeAnalysisStore
}): Promise<MistakeAnalysis | null> {
  const { context, exercise, studentId, courseId } = request
  const weakSpotCount = context.learningPattern.weakSpots.find(spot => spot.moduleId === context.moduleId)?.count ?? null
  const target = { studentId, courseId, moduleId: context.moduleId, exercise, weakSpotCount }
  const prepared = 'submissions' in request.evidence
    ? await submissionEvidence(request.evidence, target)
    : activityEvidence(request.evidence, target)
  if (!prepared) return null
  const { evidence, prompt } = prepared
  const targetFields = prompt.source === 'quiz_answer'
    ? { source: prompt.source, exerciseId: null, questionId: prompt.quiz.questionId }
    : { source: prompt.source, exerciseId: exercise.id }
  const started = Date.now()
  const model = await callWithin<StructuredModelResult>(timeoutMs, signal => request.coLearner.analyse(prompt, signal))
  const modelMs = Date.now() - started
  const checking = Date.now()
  const verdict = model.status === 'ok' ? checkMistakeAnalysis(model.value.output, {
    studentId, courseId, moduleId: context.moduleId, exerciseId: exercise.id, questionId: targetFields.questionId, evidence,
    referenceSolution: exercise.referenceSolution,
    quizAnswer: 'question' in request.evidence ? {
      text: request.evidence.question.choices[request.evidence.question.correctIndex],
      index: request.evidence.question.correctIndex,
    } : undefined,
  }) : null
  const outcome: MistakeAnalysisRun['outcome'] = model.status === 'timeout' ? 'timeout' : verdict?.analysis ? 'ok' : 'blocked'
  const tokens: ModelTokenUsage = model.status === 'ok' ? model.value.tokens : { input: null, output: null }
  const run: MistakeAnalysisRun = {
    turnId: request.turnId, studentId, courseId,
    moduleId: context.moduleId, evidenceRef: evidence.id, ...targetFields,
    startedAt: new Date(started).toISOString(), modelMs, verificationMs: Date.now() - checking,
    tokens, outcome, verdict: verdict?.decision ?? null, analysis: verdict?.analysis ?? null,
  }
  const write = await callWithin(storageTimeoutMs, signal => request.analysisRuns.record(run, signal))
  if (write.status !== 'ok') {
    console.error('Could not store the Co-learner run.')
    return null
  }
  return verdict?.analysis ?? null
}

interface AnalysisTarget {
  studentId: string
  courseId: string
  moduleId: string
  exercise: Exercise
  weakSpotCount: number | null
}

async function submissionEvidence(input: Extract<AnalysisEvidence, { submissions: SubmissionStore }>, target: AnalysisTarget) {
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
  return { evidence, prompt }
}

// Only the turn can create this proof, once the owned activity row was inserted.
function activityEvidence(input: ActivityAnalysis, target: AnalysisTarget): { evidence: DiagnosticActivity, prompt: CoLearnerContext } | null {
  const { proof } = input
  if (proof.studentId !== target.studentId || proof.courseId !== target.courseId || proof.moduleId !== target.moduleId) return null
  const shared = { evidenceRef: proof.id, weakSpotCount: target.weakSpotCount }
  if ('error' in input) {
    if (input.proof.exerciseId !== target.exercise.id) return null
    return { evidence: proof, prompt: { ...shared, source: 'run', exercise: target.exercise.statement, error: input.error } }
  }
  const { question } = input
  const { choice, questionId } = input.proof
  const answer = question.choices[choice]
  if (question.id !== questionId || choice === question.correctIndex || answer === undefined) return null
  const feedback = question.choiceFeedback?.[choice as 0 | 1 | 2 | 3]
  return { evidence: proof, prompt: { ...shared, source: 'quiz_answer', quiz: { questionId, prompt: question.prompt, choice, answer, feedback } } }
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
