import { Client } from 'pg'
import { loadBucketNames } from './catalogue.ts'
import { assertSupabaseUrl, hasDatabasePassword, projectRef, projectUrl, redact } from './env.ts'
import { readOnlyProject, type Project } from './project.ts'
import { hashedStorageObjects } from './storage.ts'

const readOnlySession = 'set default_transaction_read_only = on'

export async function openProject(options: {
  connectionString: string
  secretKey: string
  accessToken: string
  supabaseUrl?: string
  secrets: string[]
}): Promise<Project> {
  if (hasDatabasePassword(options.connectionString)) return openPostgresProject(options)
  return openManagementProject(options)
}

export async function openPostgresProject(options: {
  connectionString: string
  secretKey: string
  supabaseUrl?: string
  secrets: string[]
}): Promise<Project> {
  const supabaseUrl = options.supabaseUrl
    ? assertSupabaseUrl(options.supabaseUrl, 'The project URL')
    : projectUrl(projectRef(options.connectionString))
  const client = new Client({
    connectionString: options.connectionString,
    ssl: { rejectUnauthorized: false },
    statement_timeout: 120_000,
    query_timeout: 120_000,
    connectionTimeoutMillis: 20_000,
    application_name: 'parity-check',
  })
  try {
    await client.connect()
  } catch (error) {
    throw scrub(error, options.secrets)
  }
  const sink = {
    async query(sql: string) {
      try {
        const result = await client.query(sql)
        return { rows: result.rows as Record<string, unknown>[] }
      } catch (error) {
        throw scrub(error, options.secrets)
      }
    },
    async close() {
      await client.end()
    },
  }
  try {
    // The storage listing calls back into the project only after this returns.
    const holder: { project?: Project } = {}
    holder.project = await readOnlyProject(sink, async () => {
      const connected = holder.project
      if (!connected) throw new Error('The parity check is not connected.')
      const buckets = await loadBucketNames(connected)
      return hashedStorageObjects(supabaseUrl, options.secretKey, buckets, options.secrets)
    })
    if (!holder.project) throw new Error('The parity check is not connected.')
    return holder.project
  } catch (error) {
    await client.end().catch(() => undefined)
    throw error
  }
}

async function openManagementProject(options: {
  connectionString: string
  secretKey: string
  accessToken: string
  supabaseUrl?: string
  secrets: string[]
}): Promise<Project> {
  const ref = projectRef(options.connectionString)
  const supabaseUrl = options.supabaseUrl
    ? assertSupabaseUrl(options.supabaseUrl, 'The project URL')
    : projectUrl(ref)
  const sink = {
    async query(sql: string) {
      if (sql.trim().replace(/;+\s*$/, '').toLowerCase() === readOnlySession) return { rows: [] }
      try {
        return { rows: await managementQuery(ref, options.accessToken, sql) }
      } catch (error) {
        throw scrub(error, options.secrets)
      }
    },
    async close() {},
  }
  const holder: { project?: Project } = {}
  holder.project = await readOnlyProject(sink, async () => {
    const connected = holder.project
    if (!connected) throw new Error('The parity check is not connected.')
    const buckets = await loadBucketNames(connected)
    return hashedStorageObjects(supabaseUrl, options.secretKey, buckets, options.secrets)
  })
  if (!holder.project) throw new Error('The parity check is not connected.')
  return holder.project
}

async function managementQuery(ref: string, accessToken: string, sql: string): Promise<Record<string, unknown>[]> {
  const response = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    redirect: 'error',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': 'parity-check',
    },
    body: JSON.stringify({ query: sql }),
  })
  const text = await response.text()
  if (!response.ok) throw managementError(text, response.status)
  const body: unknown = text ? JSON.parse(text) : []
  if (!Array.isArray(body)) throw new Error('The database query failed.')
  return body.map(row => {
    if (!row || typeof row !== 'object') return {}
    return row as Record<string, unknown>
  })
}

function managementError(body: string, status: number): Error {
  let message = `The database query failed (${status}).`
  let code = ''
  try {
    const parsed: unknown = JSON.parse(body)
    if (parsed && typeof parsed === 'object') {
      const record = parsed as { message?: unknown, code?: unknown, error?: unknown }
      if (typeof record.message === 'string') message = record.message
      else if (typeof record.error === 'string') message = record.error
      if (typeof record.code === 'string') code = record.code
    }
  } catch {
    if (body.includes('does not exist')) message = body.slice(0, 500)
  }
  const error = new Error(message)
  const match = message.match(/\b(\d{5})\b/)
  if (code || match?.[1]) Object.assign(error, { code: code || match?.[1] })
  return error
}

function scrub(error: unknown, secrets: string[]): Error {
  const message = error instanceof Error ? error.message : 'The database query failed.'
  const code = typeof error === 'object' && error && 'code' in error && error.code != null ? String(error.code) : ''
  const scrubbed = new Error(redact(message, secrets))
  if (code) Object.assign(scrubbed, { code })
  return scrubbed
}
