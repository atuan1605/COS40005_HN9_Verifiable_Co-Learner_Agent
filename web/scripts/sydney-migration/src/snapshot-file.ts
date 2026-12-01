import { chmod, readFile, writeFile } from 'node:fs/promises'
import type { FreezeSnapshot } from './parity.ts'

export async function writeSnapshot(path: string, snapshot: FreezeSnapshot): Promise<void> {
  const body = `${JSON.stringify({ takenAt: new Date().toISOString(), ...snapshot }, null, 2)}\n`
  await writeFile(path, body, { mode: 0o600 })
  await chmod(path, 0o600)
}

export async function readSnapshot(path: string): Promise<FreezeSnapshot> {
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch {
    throw new Error('The snapshot file cannot be read.')
  }
  if (text.includes('SOURCE_DB_URL') || text.includes('postgres://') || text.includes('postgresql://')) {
    throw new Error('The snapshot file is not a freeze snapshot.')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('The snapshot file is not a freeze snapshot.')
  }
  return validateSnapshot(parsed)
}

function validateSnapshot(value: unknown): FreezeSnapshot {
  if (!value || typeof value !== 'object') throw new Error('The snapshot file is not a freeze snapshot.')
  const record = value as Record<string, unknown>
  if (!Array.isArray(record.tables)) throw new Error('The snapshot file is not a freeze snapshot.')
  const tables = record.tables.map(validateCounter)
  return {
    tables,
    latestAuthUserAt: timestamp(record.latestAuthUserAt),
    latestStorageObjectAt: timestamp(record.latestStorageObjectAt),
  }
}

function validateCounter(value: unknown): FreezeSnapshot['tables'][number] {
  if (!value || typeof value !== 'object') throw new Error('The snapshot file is not a freeze snapshot.')
  const record = value as Record<string, unknown>
  if (typeof record.schema !== 'string' || typeof record.table !== 'string') {
    throw new Error('The snapshot file is not a freeze snapshot.')
  }
  if (!/^[a-z_][a-z0-9_]*$/.test(record.schema) || !/^[a-z_][a-z0-9_]*$/.test(record.table)) {
    throw new Error('The snapshot file is not a freeze snapshot.')
  }
  return {
    schema: record.schema,
    table: record.table,
    inserts: counter(record.inserts),
    updates: counter(record.updates),
    deletes: counter(record.deletes),
  }
}

function counter(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error('The snapshot file is not a freeze snapshot.')
  }
  return value
}

function timestamp(value: unknown): string | null {
  if (value == null) return null
  if (typeof value !== 'string' || value.length > 40) throw new Error('The snapshot file is not a freeze snapshot.')
  return value
}
