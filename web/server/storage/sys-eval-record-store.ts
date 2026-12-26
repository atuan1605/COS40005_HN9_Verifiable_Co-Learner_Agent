import type { EvalRecordDetail, EvalRecordListItem, EvalSectionId } from '../../shared/sys-eval'

// One immutable record per run of a SysEval section other than Security, which keeps its Cyber test
// records. Only the server writes and reads it, and deletion is the only change a row allows.

export type EvalRecord = Omit<EvalRecordDetail, 'id'>

export interface EvalRecordStore {
  // Answers the new record's id.
  record: (entry: EvalRecord) => Promise<number>
  // One section's runs, newest first, without the case results.
  list: (section: EvalSectionId) => Promise<EvalRecordListItem[]>
  read: (id: number) => Promise<EvalRecordDetail | null>
  // Reruns of the removed record stay, without their link.
  remove: (id: number) => Promise<boolean>
}

export function createMemoryEvalRecordStore(): EvalRecordStore & { rows: EvalRecordDetail[] } {
  const rows: EvalRecordDetail[] = []
  let nextId = 1
  return {
    rows,
    async record(entry) {
      const id = nextId++
      rows.push({ ...structuredClone(entry), id })
      return id
    },
    async list(section) {
      return rows
        .filter(row => row.section === section)
        .sort((left, right) => right.id - left.id)
        .map(({ cases: _cases, ...item }) => ({ ...item }))
    },
    async read(id) {
      const row = rows.find(entry => entry.id === id)
      return row ? structuredClone(row) : null
    },
    async remove(id) {
      const index = rows.findIndex(entry => entry.id === id)
      if (index === -1) return false
      rows.splice(index, 1)
      for (const row of rows) if (row.rerunOf === id) row.rerunOf = null
      return true
    },
  }
}
