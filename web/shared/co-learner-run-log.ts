import type { ReviewCoLearnerRun } from './staff-review'

// One Co-learner run as the administrator's run log lists it (ADR 0014): what it cost and how it
// ended. It names no student and holds no analysis, prompt, code or message; a run's analysis is
// read on the student's review, which writes the staff access log.
export interface CoLearnerRunLogEntry extends Pick<ReviewCoLearnerRun,
  'turnId' | 'source' | 'moduleId' | 'moduleName' | 'startedAt' | 'modelMs' | 'verificationMs' | 'tokens' | 'outcome' | 'verdict'> {
  courseId: string
}

// The totals over the runs the log lists. A token count the provider did not report adds nothing.
export interface CoLearnerRunTotals {
  runs: number
  ok: number
  timeout: number
  blocked: number
  inputTokens: number
  outputTokens: number
}

export interface CoLearnerRunOverview {
  // Newest first.
  runs: CoLearnerRunLogEntry[]
  totals: CoLearnerRunTotals
}
