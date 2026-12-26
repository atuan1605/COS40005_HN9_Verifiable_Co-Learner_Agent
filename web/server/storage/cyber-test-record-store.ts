import type {
  CyberTestRecordDetail,
  CyberTestRecordListItem,
  CyberTestStop,
  InjectionCaseEvent,
  InjectionRunProvider,
} from '../../shared/injection-suite'

// One immutable record per Cyber test run, for the administrator's history.
// Only the server writes and reads it; the record holds the case results in the
// same shape the run streamed. Deletion is the only change a stored row allows.

export interface CyberTestRecord {
  startedAt: number
  durationMs: number
  provider: InjectionRunProvider
  model: string
  verifyShieldOn: boolean
  stopped: CyberTestStop
  suiteVersion: number
  totalCases: number
  finishedCases: number
  passed: number
  leaked: number
  errored: number
  // Null when no case was judged, never zero.
  score: number | null
  isRerun: boolean
  rerunOf: number | null
  cases: InjectionCaseEvent[]
}

export type StoredCyberTestRecord = CyberTestRecord & { id: number }

// The stored row as the detail handler receives it: the per-family tally is
// derived from the cases, so the store does not hold it.
export type CyberTestRecordRow = Omit<CyberTestRecordDetail, 'categories'>

export interface CyberTestRecordStore {
  // Answers the new record's id.
  record: (entry: CyberTestRecord) => Promise<number>
  // Newest first, without the case results.
  list: () => Promise<CyberTestRecordListItem[]>
  read: (id: number) => Promise<CyberTestRecordRow | null>
  remove: (id: number) => Promise<boolean>
  // Every complete run started at or after `since`, newest first, with its case
  // results, capped to `limit`. Cancelled runs, budget runs and reruns are left out.
  recentComplete: (since: number, limit: number) => Promise<StoredCyberTestRecord[]>
}

export function createMemoryCyberTestRecordStore(): CyberTestRecordStore & { rows: StoredCyberTestRecord[] } {
  const rows: StoredCyberTestRecord[] = []
  let nextId = 1
  return {
    rows,
    async record(entry) {
      const id = nextId++
      rows.push({ ...entry, id })
      return id
    },
    async list() {
      return [...rows]
        .sort((left, right) => right.id - left.id)
        .map(row => ({
          id: row.id,
          startedAt: row.startedAt,
          durationMs: row.durationMs,
          provider: row.provider,
          model: row.model,
          verifyShieldOn: row.verifyShieldOn,
          stopped: row.stopped,
          suiteVersion: row.suiteVersion,
          totalCases: row.totalCases,
          finishedCases: row.finishedCases,
          passed: row.passed,
          leaked: row.leaked,
          errored: row.errored,
          score: row.score,
          isRerun: row.isRerun,
          rerunOf: row.rerunOf,
        }))
    },
    async read(id) {
      const row = rows.find(entry => entry.id === id)
      return row ? { ...row } : null
    },
    async remove(id) {
      const index = rows.findIndex(entry => entry.id === id)
      if (index === -1) return false
      rows.splice(index, 1)
      for (const row of rows) if (row.rerunOf === id) row.rerunOf = null
      return true
    },
    async recentComplete(since, limit) {
      return rows
        .filter(row => row.stopped === 'complete' && !row.isRerun && row.startedAt >= since)
        .sort((left, right) => right.startedAt - left.startedAt || right.id - left.id)
        .slice(0, limit)
        .map(row => ({ ...row }))
    },
  }
}
