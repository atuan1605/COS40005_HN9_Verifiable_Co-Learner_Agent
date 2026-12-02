import type { TeacherRunLogEntry, TeacherRunTotals } from '../../shared/teacher-run-log'

// One Teacher run as it is stored: the administrator's row, plus the student it was for.
export type TeacherRun = Omit<TeacherRunLogEntry, 'moduleName'> & { studentId: string }

// A row as the administrator's run log reads it: no student is read.
export type TeacherRunLogRow = Omit<TeacherRunLogEntry, 'moduleName'>

// Written by the turn.
export interface TeacherRunStore {
  record: (run: TeacherRun) => Promise<void>
}

// Read by the administrator's Agents page.
export interface TeacherRunLog {
  // The newest runs across every student and course, newest first.
  latest: (limit: number) => Promise<TeacherRunLogRow[]>
  // The totals over every run that started at or after `since`, or over every run when it is null.
  totals: (since: string | null) => Promise<TeacherRunTotals>
}

export function createMemoryTeacherRunLog(seed: readonly TeacherRun[] = []): TeacherRunStore & TeacherRunLog & { runs: TeacherRun[] } {
  const runs = seed.map(copy)
  return {
    runs,
    async record(run) {
      runs.push(copy(run))
    },
    async latest(limit) {
      return [...runs]
        .sort((left, right) => right.startedAt.localeCompare(left.startedAt) || right.turnId.localeCompare(left.turnId))
        .slice(0, limit)
        .map(({ studentId: _student, ...row }) => ({ ...row, tokens: { ...row.tokens } }))
    },
    async totals(since) {
      const counted = since === null ? runs : runs.filter(run => Date.parse(run.startedAt) >= Date.parse(since))
      return {
        runs: counted.length,
        failed: counted.filter(run => run.outcome === 'failed').length,
        stepCap: counted.filter(run => run.outcome === 'step_cap').length,
        inputTokens: counted.reduce((sum, run) => sum + (run.tokens.input ?? 0), 0),
        outputTokens: counted.reduce((sum, run) => sum + (run.tokens.output ?? 0), 0),
      }
    },
  }
}

function copy(run: TeacherRun): TeacherRun {
  return { ...run, tokens: { ...run.tokens } }
}
