import { assertReadOnly } from './guard.ts'

export interface StoredObject {
  bucket: string
  path: string
  size: number
  sha256: string
}

export interface Project {
  query(sql: string): Promise<Record<string, unknown>[]>
  storageObjects(): Promise<StoredObject[]>
  close(): Promise<void>
}

export interface QuerySink {
  query(sql: string): Promise<{ rows: readonly Record<string, unknown>[] }>
  close?: () => Promise<void>
}

export async function readOnlyProject(sink: QuerySink, objects: () => Promise<StoredObject[]>): Promise<Project> {
  await sink.query('set default_transaction_read_only = on')
  return {
    async query(sql) {
      assertReadOnly(sql)
      const result = await sink.query(sql)
      return result.rows.map(row => ({ ...row }))
    },
    storageObjects: objects,
    async close() {
      await sink.close?.()
    },
  }
}
