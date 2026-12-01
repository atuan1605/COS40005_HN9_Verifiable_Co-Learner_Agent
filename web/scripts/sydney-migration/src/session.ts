import { Client } from 'pg'
import type { DirectDatabase } from './database-url.ts'
import { redact } from './env.ts'

export async function openSession(database: DirectDatabase, options: {
  readOnly: boolean
  applicationName: string
  secrets: string[]
}): Promise<Client> {
  const client = new Client({
    host: database.host,
    port: Number(database.port),
    user: database.user,
    password: database.password,
    database: database.database,
    ssl: { rejectUnauthorized: false },
    application_name: options.applicationName,
    statement_timeout: 120_000,
    query_timeout: 120_000,
    connectionTimeoutMillis: 20_000,
  })
  try {
    await client.connect()
    if (options.readOnly) await client.query('set default_transaction_read_only = on')
  } catch (error) {
    await client.end().catch(() => undefined)
    throw new Error(redact(error instanceof Error ? error.message : 'The database connection failed.', options.secrets))
  }
  return client
}

export async function queryRows(client: Client, sql: string): Promise<Record<string, unknown>[]> {
  const result = await client.query(sql)
  return result.rows as Record<string, unknown>[]
}
