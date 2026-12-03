import { createHash } from 'node:crypto'
import type { CoLearnerScope } from './scope'

// Equality-only identity. Canonical keys make database and in-memory reads
// independent of object insertion order.
export function stateVersion(scope: CoLearnerScope, records: unknown): string {
  return createHash('sha256').update(canonical({
    studentId: scope.studentId,
    courseId: scope.courseId,
    records,
  })).digest('hex')
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value !== null && typeof value === 'object') {
    return '{' + Object.entries(value).filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => JSON.stringify(key) + ':' + canonical(item)).join(',') + '}'
  }
  return JSON.stringify(value) ?? 'null'
}

// Legacy/in-memory callers can derive identity from the records they already
// hold. Production supplies all-source watermarks from one database snapshot.
export function unorderedRecords(rows: readonly unknown[]): string[] {
  return rows.map(canonical).sort()
}
