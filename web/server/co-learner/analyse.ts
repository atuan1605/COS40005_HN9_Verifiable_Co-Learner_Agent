import type { MistakeAnalysis } from '../../shared/mistake-analysis'
import { submissionCheckForResult } from '../agents'
import { callWithin } from '../bounded-call'
import type { QuizQuestion } from '../course'
import type { ModelTokenUsage, StructuredModelResult } from '../language-model'
import type { MistakeAnalysisRun, MistakeAnalysisStore, MistakeAnalysisTarget } from '../storage/mistake-analysis-store'
import type { SubmissionStore } from '../storage/submission-store'
import { checkMistakeAnalysis, type DiagnosticActivity, type DiagnosticMessage, type MistakeAnalysisVerdict } from '../verify-shield'
import { type AnalysisModel, type CoLearnerContext } from './analysis-request'
import type { CoLearnerScope } from './scope'

const timeoutMs = 5_000
const storageTimeoutMs = 1_000

// A failed Run or a wrong Quiz answer the server stored this turn, with what the
// model reads from it.
export type ActivityAnalysis =
  | { proof: Extract<DiagnosticActivity, { source: 'run' }>, error: Extract<CoLearnerContext, { source: 'run' }>['error'] }
  | { proof: Extract<DiagnosticActivity, { source: 'quiz_answer' }>, question: QuizQuestion }

// A chat message of the student's own proposed work, analysed after the reply.
export interface ChatAnalysis {
  message: DiagnosticMessage
  time: string
  text: string
}

// An accepted Editor snapshot: its activity event and the draft it carried, which is used for this
// call only and never stored.
export interface SnapshotAnalysis {
  proof: Extract<DiagnosticActivity, { source: 'snapshot' }>
  code: string
}

// What evidence to analyse this turn.
export type EvidenceAnalysis = { source: 'submission', evidenceRef: string } | ActivityAnalysis | SnapshotAnalysis

export interface AnalysisRequest {
  turnId: string
  weakSpotCount: number | null
  // Writes the VerifyShield's ruling on this analysis to the decision log. Not called when the model
  // timed out or failed, since there was nothing to rule on.
  recordDecision?: (verdict: MistakeAnalysisVerdict) => Promise<void>
  // Set by the Learning event worker (ADR 0025): a Submission that cannot be read or a run that
  // cannot be stored throws, before any decision is written, so the queue delivers the event
  // again. In the turn they return null, as the analysis being unavailable.
  throwOnStorageFailure?: boolean
}

export interface AnalysisDependencies {
  analyse: AnalysisModel
  analysisRuns: MistakeAnalysisStore
  submissions?: SubmissionStore
}

type AnalysisTarget = {
  studentId: string
  courseId: string
  moduleId: string
  exercise: CoLearnerScope['exercise']
  weakSpotCount: number | null
}

type VerificationScope = Parameters<typeof checkMistakeAnalysis>[1]

interface PreparedAnalysis {
  evidence: VerificationScope['evidence']
  prompt: CoLearnerContext
  target: MistakeAnalysisTarget
  quizAnswer?: VerificationScope['quizAnswer']
}

export async function analyseEvidence(
  deps: AnalysisDependencies,
  scope: CoLearnerScope,
  evidence: EvidenceAnalysis,
  request: AnalysisRequest,
): Promise<MistakeAnalysis | null> {
  const target = analysisTarget(scope, request)
  return run(deps, scope, await prepare(deps, evidence, target, request.throwOnStorageFailure === true), request)
}

export async function analyseMessage(
  deps: AnalysisDependencies,
  scope: CoLearnerScope,
  message: ChatAnalysis,
  request: AnalysisRequest,
): Promise<MistakeAnalysis | null> {
  const target = analysisTarget(scope, request)
  return run(deps, scope, chatEvidence(message, target), request)
}

async function prepare(deps: AnalysisDependencies, evidence: EvidenceAnalysis, target: AnalysisTarget, throwOnStorageFailure: boolean): Promise<PreparedAnalysis | null> {
  return 'source' in evidence
    ? submissionEvidence(deps.submissions, evidence.evidenceRef, target, throwOnStorageFailure)
    : activityEvidence(evidence, target)
}

async function run(
  deps: AnalysisDependencies,
  scope: CoLearnerScope,
  prepared: PreparedAnalysis | null,
  request: AnalysisRequest,
): Promise<MistakeAnalysis | null> {
  if (!prepared) return null
  const { studentId, courseId, moduleId, exercise } = scope
  const { evidence, prompt } = prepared
  const started = Date.now()
  const model = await callWithin<StructuredModelResult>(timeoutMs, signal => deps.analyse(prompt, signal))
  const modelMs = Date.now() - started
  const checking = Date.now()
  const verdict = model.status === 'ok' ? checkMistakeAnalysis(model.value.output, {
    studentId, courseId, moduleId, exerciseId: exercise.id, questionId: prepared.target.questionId, evidence,
    referenceSolution: exercise.referenceSolution,
    quizAnswer: prepared.quizAnswer,
  }) : null
  const outcome: MistakeAnalysisRun['outcome'] = model.status === 'timeout' ? 'timeout' : verdict?.analysis ? 'ok' : 'blocked'
  const tokens: ModelTokenUsage = model.status === 'ok' ? model.value.tokens : { input: null, output: null }
  const record: MistakeAnalysisRun = {
    turnId: request.turnId, studentId, courseId,
    moduleId, evidenceRef: evidence.id, ...prepared.target,
    startedAt: new Date(started).toISOString(), modelMs, verificationMs: Date.now() - checking,
    tokens, outcome, verdict: verdict?.decision ?? null, analysis: verdict?.analysis ?? null,
    rawOutput: model.status === 'ok' ? rawOutputOf(model.value) : null,
  }
  const write = await callWithin(storageTimeoutMs, signal => deps.analysisRuns.record(record, signal))
  if (write.status !== 'ok' && request.throwOnStorageFailure) throw new Error('Could not store the Co-learner run.')
  // The evidence already has a run. Keep this verdict for the caller and write no second decision.
  if (write.status === 'ok' && write.value === 'duplicate') return verdict?.analysis ?? null
  if (verdict && request.recordDecision) {
    try {
      await request.recordDecision(verdict)
    }
    catch {
      console.error('Could not store the Co-learner decision.')
    }
  }
  if (write.status !== 'ok') {
    console.error('Could not store the Co-learner run.')
    return null
  }
  return verdict?.analysis ?? null
}

function analysisTarget(scope: CoLearnerScope, request: AnalysisRequest): AnalysisTarget {
  return { ...scope, weakSpotCount: request.weakSpotCount }
}

// The model's own words, before the VerifyShield screened them, kept for staff review. Capped, so a
// runaway reply cannot fill the row.
const rawOutputLimit = 20_000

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

async function submissionEvidence(submissions: SubmissionStore | undefined, evidenceRef: string, target: AnalysisTarget, throwOnStorageFailure: boolean): Promise<PreparedAnalysis | null> {
  if (!submissions) return null
  const { studentId, moduleId, exercise, weakSpotCount } = target
  const read = await callWithin(storageTimeoutMs, () => submissions.read(studentId, evidenceRef))
  if (read.status !== 'ok' && throwOnStorageFailure) throw new Error('Could not read the Submission.')
  const evidence = read.status === 'ok' ? read.value : null
  if (!evidence || evidence.id !== evidenceRef || evidence.studentId !== studentId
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
function activityEvidence(input: ActivityAnalysis | SnapshotAnalysis, target: AnalysisTarget): PreparedAnalysis | null {
  const { proof } = input
  if (proof.studentId !== target.studentId || proof.courseId !== target.courseId || proof.moduleId !== target.moduleId) return null
  const shared = { evidenceRef: proof.id, weakSpotCount: target.weakSpotCount }
  if ('code' in input) {
    if (input.proof.exerciseId !== target.exercise.id) return null
    return {
      evidence: input.proof,
      prompt: { ...shared, source: 'snapshot', exercise: target.exercise.statement, code: input.code.slice(0, 16_384) },
      target: { source: 'snapshot', exerciseId: input.proof.exerciseId },
    }
  }
  if ('error' in input) {
    if (input.proof.exerciseId !== target.exercise.id) return null
    return {
      evidence: input.proof,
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
    evidence: input.proof,
    prompt: { ...shared, source: 'quiz_answer', quiz: { questionId, prompt: question.prompt, choice, answer, feedback } },
    target: { source: 'quiz_answer', exerciseId: null, questionId },
    quizAnswer: { text: question.choices[question.correctIndex], index: question.correctIndex },
  }
}
