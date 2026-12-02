import type { ReviewCoLearnerRun } from './staff-review'

// One Co-learner run as the administrator's run log lists it (ADR 0014): what it cost, how it ended
// and what the model returned before the VerifyShield screened it. It names no student and holds no
// prompt, code or message; the checked analysis is read on the student's review, which writes the
// staff access log.
export interface CoLearnerRunLogEntry extends Pick<ReviewCoLearnerRun,
  'turnId' | 'source' | 'moduleId' | 'moduleName' | 'startedAt' | 'modelMs' | 'verificationMs' | 'tokens' | 'outcome' | 'verdict' | 'rawOutput'> {
  courseId: string
}

// What a span of runs cost and how many failed. A token count the provider did not report adds nothing.
export interface CoLearnerRunTotals {
  runs: number
  timeout: number
  blocked: number
  inputTokens: number
  outputTokens: number
}

export interface CoLearnerRunOverview {
  // The newest runs, newest first.
  runs: CoLearnerRunLogEntry[]
  // Over every run stored, not only the runs listed, and over the 30 days before the call.
  totals: { allTime: CoLearnerRunTotals, lastThirtyDays: CoLearnerRunTotals }
}
