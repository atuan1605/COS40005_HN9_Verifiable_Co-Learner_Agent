import type { CoLearnerRunLogEntry } from '../../shared/co-learner-run-log'

// A row of `co_learner_runs` as the administrator's run log reads it: no student, no evidence
// reference and no analysis are read.
export type CoLearnerRunLogRow = Omit<CoLearnerRunLogEntry, 'moduleName'>

export interface CoLearnerRunLog {
  // The newest runs across every student and course, newest first.
  latest: (limit: number) => Promise<CoLearnerRunLogRow[]>
}

export function createMemoryCoLearnerRunLog(rows: readonly CoLearnerRunLogRow[]): CoLearnerRunLog {
  return {
    async latest(limit) {
      return [...rows]
        .sort((left, right) => right.startedAt.localeCompare(left.startedAt) || right.turnId.localeCompare(left.turnId))
        .slice(0, limit)
        .map(row => ({ ...row, tokens: { ...row.tokens } }))
    },
  }
}
