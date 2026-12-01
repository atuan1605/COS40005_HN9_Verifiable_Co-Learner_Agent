import { spawnSync } from 'node:child_process'
import { chmod, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { envFileIsPrivate, hasDatabasePassword, loadMigrationEnv, projectRef, projectUrl, redact } from '../src/env.ts'

const password = 'supersecretpassword'
const sourceUrl = `postgresql://postgres.abcdefghijklmnopqrst:${password}@aws-0-eu-west-1.pooler.supabase.com:5432/postgres`

async function envFile(contents: string, mode = 0o600): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'parity-env-'))
  const path = join(directory, 'migration.env')
  await writeFile(path, contents, { mode })
  await chmod(path, mode)
  return path
}

it('reads the migration env file and does not echo a missing value', async () => {
  const path = await envFile(`
    SOURCE_DB_URL="${sourceUrl}"
    # destination still to be filled in
    DEST_DB_URL=
    SOURCE_SECRET_KEY=source-secret-key
    DEST_SECRET_KEY=destination-secret-key
    export SUPABASE_ACCESS_TOKEN=access-token-value
  `)
  await expect(loadMigrationEnv(path)).rejects.toThrow('DEST_DB_URL is not set in the migration env file.')
  await expect(loadMigrationEnv(path)).rejects.not.toThrow(/supersecretpassword|source-secret-key|access-token-value/)
})

it('requires the access token and redacts every secret', async () => {
  const path = await envFile(`
    SOURCE_DB_URL='${sourceUrl}'
    DEST_DB_URL=postgresql://postgres:destination-secret@db.nopyjjyimtmvuucsirxb.supabase.co:5432/postgres
    SOURCE_SECRET_KEY=source-secret-key
    DEST_SECRET_KEY=destination-secret-key
    SUPABASE_ACCESS_TOKEN=
  `)
  await expect(loadMigrationEnv(path)).rejects.toThrow('SUPABASE_ACCESS_TOKEN is not set in the migration env file.')

  const complete = await envFile(`
    SOURCE_DB_URL=${sourceUrl}
    DEST_DB_URL=postgresql://postgres:destination-secret@db.nopyjjyimtmvuucsirxb.supabase.co:5432/postgres
    SOURCE_SECRET_KEY=source-secret-key
    DEST_SECRET_KEY=destination-secret-key
    SUPABASE_ACCESS_TOKEN=access-token-value
    SOURCE_URL=https://abcdefghijklmnopqrst.supabase.co
  `)
  const env = await loadMigrationEnv(complete)
  expect(env.sourceUrl).toBe('https://abcdefghijklmnopqrst.supabase.co')
  expect(projectRef(env.sourceDbUrl)).toBe('abcdefghijklmnopqrst')
  expect(projectUrl(projectRef(env.destDbUrl))).toBe('https://nopyjjyimtmvuucsirxb.supabase.co')
  const leaked = `connect ${sourceUrl} with source-secret-key and access-token-value`
  expect(redact(leaked, env.secrets)).toBe('connect [redacted] with [redacted] and [redacted]')
  expect(redact(leaked, env.secrets)).not.toContain(password)
})

it('treats a group-readable env file as not private', () => {
  expect(envFileIsPrivate(0o100600)).toBe(true)
  expect(envFileIsPrivate(0o100640)).toBe(false)
})

it('does not print a connection string when the env file is missing', () => {
  const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url))
  const result = spawnSync(process.execPath, ['--experimental-strip-types', cli, 'check', '--env', '/tmp/parity-missing-colearner.env'], {
    encoding: 'utf8',
  })
  expect(result.status).toBe(2)
  expect(`${result.stdout}${result.stderr}`).toContain('The migration env file is missing')
  expect(`${result.stdout}${result.stderr}`).not.toContain('postgresql://')
})

it('treats a placeholder database password as absent', () => {
  const placeholder = 'postgresql://postgres.abcdefghijklmnopqrst:[YOUR-PASSWORD]@aws-0-eu-west-1.pooler.supabase.com:5432/postgres'
  const withoutPassword = 'postgresql://postgres.abcdefghijklmnopqrst@aws-0-eu-west-1.pooler.supabase.com:5432/postgres'
  const withPassword = `postgresql://postgres.abcdefghijklmnopqrst:${password}@aws-0-eu-west-1.pooler.supabase.com:5432/postgres`
  expect(hasDatabasePassword(placeholder)).toBe(false)
  expect(hasDatabasePassword(withoutPassword)).toBe(false)
  expect(hasDatabasePassword(withPassword)).toBe(true)
  expect(projectRef(withoutPassword)).toBe('abcdefghijklmnopqrst')
})

it('rejects a connection string that does not name a project without echoing the password', () => {
  expect(() => projectRef(`postgresql://postgres:${password}@example.com/postgres`)).toThrow(/project ref/)
  try {
    projectRef(`postgresql://postgres:${password}@example.com/postgres`)
  } catch (error) {
    expect(error instanceof Error ? error.message : '').not.toContain(password)
  }
})
