import type { MistakeAnalysis } from '../../shared/mistake-analysis'
import { submissionCheckForResult, type CoLearner, type TeacherContext } from '../agents'
import type { Exercise } from '../course'
import type { ModelTokenUsage, StructuredModelResult } from '../language-model'
import type { MistakeAnalysisRun, MistakeAnalysisStore } from '../storage/mistake-analysis-store'
import type { SubmissionStore } from '../storage/submission-store'
import { checkMistakeAnalysis } from '../verify-shield'

const timeoutMs = 5_000
const storageTimeoutMs = 1_000

export async function analyseSubmission(request: {
  turnId: string
  studentId: string
  courseId: string
  exercise: Exercise
  context: TeacherContext
  evidenceRef: string
  submissions: SubmissionStore
  coLearner: CoLearner
  analysisRuns: MistakeAnalysisStore
}): Promise<MistakeAnalysis | null> {
  const { context, exercise } = request
  const read = await callWithin(storageTimeoutMs, () => request.submissions.read(request.studentId, request.evidenceRef))
  const evidence = read.status === 'ok' ? read.value : null
  if (!evidence || evidence.id !== request.evidenceRef || evidence.studentId !== request.studentId
    || evidence.moduleId !== context.moduleId || evidence.exerciseId !== exercise.id || evidence.outcome !== 'failed') return null
  const failedTests = evidence.results.flatMap((test, index) => {
    if (test.passed) return []
    const feedback = submissionCheckForResult(exercise.tests, test, index)?.feedback
    return [{ name: test.name, expected: test.expected, actual: test.actual.slice(0, 1024), ...(feedback ? { feedback } : {}) }]
  })
  if (failedTests.length === 0) return null

  const started = Date.now()
  const model = await callWithin<StructuredModelResult>(timeoutMs, signal => request.coLearner.analyse({
    evidenceRef: evidence.id,
    exercise: exercise.statement,
    code: evidence.code.slice(0, 16_384),
    failedTests,
    weakSpotCount: context.learningPattern.weakSpots.find(spot => spot.moduleId === context.moduleId)?.count ?? null,
  }, signal))
  const modelMs = Date.now() - started
  const checking = Date.now()
  const verdict = model.status === 'ok' ? checkMistakeAnalysis(model.value.output, {
    studentId: request.studentId, moduleId: context.moduleId, exerciseId: exercise.id, evidence,
    referenceSolution: exercise.referenceSolution,
  }) : null
  const outcome: MistakeAnalysisRun['outcome'] = model.status === 'timeout' ? 'timeout' : verdict?.analysis ? 'ok' : 'blocked'
  const tokens: ModelTokenUsage = model.status === 'ok' ? model.value.tokens : { input: null, output: null }
  const run: MistakeAnalysisRun = {
    turnId: request.turnId, studentId: request.studentId, courseId: request.courseId,
    moduleId: context.moduleId, exerciseId: exercise.id, source: 'submission', evidenceRef: evidence.id,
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
