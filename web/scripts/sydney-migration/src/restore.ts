// Restore the dump into the Sydney project in one transaction. Triggers are held
// off while the rows load, so the auth.users trigger does not create a second
// student and decisions are not re-stamped. A failure rolls the transaction back.
// roles.sql is not applied. Run this only after the destination has been reset.
//
//   npm run restore
//   npm run restore -- --grants-only
//
// --grants-only repeats the privilege cleanup without loading the dump again.
// PostgreSQL 17 or newer psql must be on PATH, the same major version as pg_dump.

import { chmod, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { clientEnvironment, pgPassLine, runCommand } from './command.ts'
import { parseDirectDatabase } from './database-url.ts'
import { assertDumpOutsideRepository } from './dump-dir.ts'
import { defaultEnvPath, loadMigrationEnv, redact } from './env.ts'
import {
  extraGrants,
  grantsFromRows,
  grantsMissingOnDestination,
  revokeStatement,
  routineGrantSql,
  schemaGrantSql,
  sequenceGrantSql,
  tableGrantSql,
  type Grant,
} from './grants.ts'
import { prepareSchemaDump } from './prepare-schema.ts'
import { irelandProjectRef, sydneyProjectRef } from './projects.ts'
import { openSession, queryRows } from './session.ts'
import type { Client } from 'pg'

const historySql = `CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version text NOT NULL PRIMARY KEY,
  statements text[],
  name text,
  created_by text,
  idempotency_key text,
  rollback text[]
);
`

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    env: { type: 'string', default: defaultEnvPath },
    dir: { type: 'string', default: join(homedir(), 'colearner-migration', 'dumps') },
    'grants-only': { type: 'boolean', default: false },
  },
})

main().catch(error => {
  const message = error instanceof Error ? error.message : 'The restore failed.'
  process.stderr.write(`${message}\n`)
  process.exitCode = 1
})

async function main(): Promise<void> {
  const env = await loadMigrationEnv(values.env)
  const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url))
  const dumpDir = assertDumpOutsideRepository(values.dir, repoRoot)
  const sourceDb = parseDirectDatabase(env.sourceDbUrl, irelandProjectRef, 'SOURCE_DB_URL')
  const destinationDb = parseDirectDatabase(env.destDbUrl, sydneyProjectRef, 'DEST_DB_URL')
  try {
    if (!values['grants-only']) await restoreDump(dumpDir, destinationDb, env.secrets)
    await revokeExtraGrants(sourceDb, destinationDb, env.secrets)
  } catch (error) {
    throw new Error(redact(error instanceof Error ? error.message : 'The restore failed.', env.secrets))
  }
}

async function restoreDump(dumpDir: string, destinationDb: ReturnType<typeof parseDirectDatabase>, secrets: string[]): Promise<void> {
  const schema = prepareSchemaDump(await readFile(join(dumpDir, 'schema.sql'), 'utf8'))
  const schemaFile = join(dumpDir, 'schema-restore.sql')
  const historyFile = join(dumpDir, 'history-schema.sql')
  const restoreFile = join(dumpDir, 'restore.sql')
  await writeFile(schemaFile, schema, { mode: 0o600 })
  await writeFile(historyFile, historySql, { mode: 0o600 })
  const script = `\\set ON_ERROR_STOP on
BEGIN;
\\i ${psqlPath(schemaFile)}
SELECT pg_catalog.set_config('search_path', 'public', false);
\\i ${psqlPath(join(dumpDir, 'schema-extras.sql'))}
\\i ${psqlPath(historyFile)}
SET session_replication_role = replica;
\\i ${psqlPath(join(dumpDir, 'data-app.sql'))}
\\i ${psqlPath(join(dumpDir, 'data-auth.sql'))}
\\i ${psqlPath(join(dumpDir, 'data-migrations.sql'))}
COMMIT;
`
  if (script.includes('roles.sql')) throw new Error('The restore must not apply roles.sql.')
  await writeFile(restoreFile, script, { mode: 0o600 })
  await chmod(schemaFile, 0o600)
  await chmod(historyFile, 0o600)
  await chmod(restoreFile, 0o600)
  const passFile = join(dumpDir, '.pgpass-dest')
  await writeFile(passFile, pgPassLine(destinationDb), { mode: 0o600 })
  try {
    await runCommand('psql', ['-v', 'ON_ERROR_STOP=1', '-f', restoreFile], clientEnvironment(destinationDb, passFile, false), secrets)
  } finally {
    await rm(passFile, { force: true })
  }
  process.stdout.write('Sydney restore committed in one transaction.\n')
}

async function revokeExtraGrants(
  sourceDb: ReturnType<typeof parseDirectDatabase>,
  destinationDb: ReturnType<typeof parseDirectDatabase>,
  secrets: string[],
): Promise<void> {
  const source = await openSession(sourceDb, { readOnly: true, applicationName: 'sydney-grant-source', secrets })
  const destination = await openSession(destinationDb, { readOnly: false, applicationName: 'sydney-grant-dest', secrets })
  try {
    const sourceGrants = await loadGrants(source)
    const destinationGrants = await loadGrants(destination)
    const extra = extraGrants(sourceGrants, destinationGrants).map(revokeStatement).sort()
    if (extra.length > 0) {
      await destination.query('begin')
      try {
        for (const statement of extra) await destination.query(statement)
        await destination.query('commit')
      } catch (error) {
        await destination.query('rollback')
        throw error
      }
    }
    const missing = grantsMissingOnDestination(sourceGrants, destinationGrants)
    process.stdout.write(`Revoked ${extra.length} destination-only grants.\n`)
    if (missing.length > 0) {
      const sample = missing.slice(0, 15).map(grant => `${grant.kind} ${grant.schema}.${grant.name} ${grant.grantee} ${grant.privilege}`)
      throw new Error(`The destination is missing ${missing.length} grants the source has: ${sample.join('; ')}`)
    }
  } finally {
    await source.end().catch(() => undefined)
    await destination.end().catch(() => undefined)
  }
}

async function loadGrants(client: Client): Promise<Grant[]> {
  const tables = await queryRows(client, tableGrantSql)
  const routines = await queryRows(client, routineGrantSql)
  const sequences = await queryRows(client, sequenceGrantSql)
  const schemas = await queryRows(client, schemaGrantSql)
  return [
    ...grantsFromRows('table', tables),
    ...grantsFromRows('routine', routines),
    ...grantsFromRows('sequence', sequences),
    ...grantsFromRows('schema', schemas),
  ]
}

function psqlPath(file: string): string {
  if (/[\s'"]/.test(file)) throw new Error('The dump path cannot contain spaces or quotes.')
  return file
}
