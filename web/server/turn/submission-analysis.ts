import type { MistakeAnalysis } from '../../shared/mistake-analysis'
import type { CoLearner, TeacherContext } from '../agents'
import type { Exercise } from '../course'
import type { ModelTokenUsage, StructuredModelResult } from '../language-model'
import type { MistakeAnalysisRun, MistakeAnalysisStore } from '../storage/mistake-analysis-store'
import type { SubmissionStore } from '../storage/submission-store'
import { checkMistakeAnalysis } from '../verify-shield'

const timeoutMs = 5_000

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
  const evidence = await request.submissions.read(request.studentId, request.evidenceRef).catch(() => null)
  if (!evidence || evidence.id !== request.evidenceRef || evidence.studentId !== request.studentId
    || evidence.moduleId !== context.moduleId || evidence.exerciseId !== exercise.id || evidence.outcome !== 'failed') return null
  const failedTests = evidence.results.filter(test => !test.passed).map(test => {
    const feedback = exercise.tests.find(item => item.name === test.name)?.feedback
    return { name: test.name, expected: test.expected, actual: test.actual.slice(0, 1024), ...(feedback ? { feedback } : {}) }
  })
  if (failedTests.length === 0) return null

  const started = Date.now()
  const abort = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  let response: StructuredModelResult | null = null
  let outcome: MistakeAnalysisRun['outcome'] = 'blocked'
  try {
    response = await Promise.race([
      new Promise<null>(resolve => {
        timer = setTimeout(() => {
          resolve(null)
          abort.abort()
        }, timeoutMs)
      }),
      request.coLearner.analyse({
        evidenceRef: evidence.id,
        exercise: exercise.statement,
        code: evidence.code.slice(0, 16_384),
        failedTests,
        unresolvedMistakes: context.learningPattern.weakSpots.find(spot => spot.moduleId === context.moduleId)?.count ?? 0,
      }, abort.signal),
    ])
  }
  catch {
    // The Teacher can still use the checked work and the lecturer's feedback.
  }
  finally {
    clearTimeout(timer)
  }
  const modelMs = Date.now() - started
  const checking = Date.now()
  const verdict = response ? checkMistakeAnalysis(response.output, {
    studentId: request.studentId, moduleId: context.moduleId, exerciseId: exercise.id, evidence,
    referenceSolution: exercise.referenceSolution,
  }) : null
  if (abort.signal.aborted) outcome = 'timeout'
  else if (verdict?.analysis) outcome = 'ok'
  const tokens: ModelTokenUsage = response?.tokens ?? { input: null, output: null }
  try {
    await request.analysisRuns.record({
      turnId: request.turnId, studentId: request.studentId, courseId: request.courseId,
      moduleId: context.moduleId, exerciseId: exercise.id, source: 'submission', evidenceRef: evidence.id,
      startedAt: new Date(started).toISOString(), modelMs, verificationMs: Date.now() - checking,
      tokens, outcome, verdict: verdict?.decision ?? null, analysis: verdict?.analysis ?? null,
    })
  }
  catch {
    console.error('Could not store the Co-learner run.')
    return null
  }
  return verdict?.analysis ?? null
}
