import type { ReviewCoLearnerRun } from '../../shared/staff-review'
import { moduleName, type Course } from '../course'
import type { StoredCoLearnerRun } from '../storage/staff-review-store'
import { evidenceOf, type ReviewedWork } from './review-mistakes'

// Each stored Co-learner run in the review's words: the log's own fields, the module's name and
// a link to its evidence where the reference leads to the student's own work. The stored row
// holds no prompt or message; its raw output is the model's own reply, kept for staff.
export function reviewCoLearnerRuns(runs: readonly StoredCoLearnerRun[], work: ReviewedWork, course: Course): ReviewCoLearnerRun[] {
  return runs.map(run => ({
    turnId: run.turnId,
    source: run.source,
    moduleId: run.moduleId,
    moduleName: moduleName(course, run.moduleId),
    exerciseId: run.exerciseId,
    questionId: run.questionId,
    startedAt: run.startedAt,
    modelMs: run.modelMs,
    verificationMs: run.verificationMs,
    tokens: { input: run.tokens.input, output: run.tokens.output },
    outcome: run.outcome,
    verdict: run.verdict,
    analysis: run.analysis,
    rawOutput: run.rawOutput,
    evidence: evidenceOf(run, work),
  }))
}
