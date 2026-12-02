import type { CoLearnerRunLogEntry, CoLearnerRunTotals } from '../../shared/co-learner-run-log'

// A row of `co_learner_runs` as the administrator's run log reads it: no student, no evidence
// reference and no checked analysis are read; the raw output is.
export type CoLearnerRunLogRow = Omit<CoLearnerRunLogEntry, 'moduleName'>

export interface CoLearnerRunLog {
  // The newest runs across every student and course, newest first.
  latest: (limit: number) => Promise<CoLearnerRunLogRow[]>
  // The totals over every run that started at or after `since`, or over every run when it is null.
  totals: (since: string | null) => Promise<CoLearnerRunTotals>
}

export function createMemoryCoLearnerRunLog(rows: readonly CoLearnerRunLogRow[]): CoLearnerRunLog {
  return {
    async latest(limit) {
      return [...rows]
        .sort((left, right) => right.startedAt.localeCompare(left.startedAt) || right.turnId.localeCompare(left.turnId))
        .slice(0, limit)
        .map(row => ({ ...row, tokens: { ...row.tokens } }))
    },
    async totals(since) {
      const counted = since === null ? rows : rows.filter(row => Date.parse(row.startedAt) >= Date.parse(since))
      return {
        runs: counted.length,
        timeout: counted.filter(row => row.outcome === 'timeout').length,
        blocked: counted.filter(row => row.outcome === 'blocked').length,
        inputTokens: counted.reduce((sum, row) => sum + (row.tokens.input ?? 0), 0),
        outputTokens: counted.reduce((sum, row) => sum + (row.tokens.output ?? 0), 0),
      }
    },
  }
}
