// Restore the dump into the Sydney project. The committing run is one transaction:
// schema, rows with triggers held off, then revocation of grants Sydney gained
// and Ireland does not have. A failure rolls that transaction back.
//
// The grant list is learned by loading the dump once and rolling back, because
// those grants do not exist until the tables do, and another connection cannot
// see them before commit. roles.sql is not applied. Reset Sydney before running
// this. The env file must use the direct host db.<ref>.supabase.co port 5432.
//
//   npm run restore
//
// PostgreSQL 17 or newer psql must be on PATH, the same major version as pg_dump.

import { chmod, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { clientEnvironment, pgPassLine, runCommand } from './command.ts'
import { parseDirectDatabase, type DirectDatabase } from './database-url.ts'
import { assertDumpOutsideRepository } from './dump-dir.ts'
import { defaultEnvPath, loadMigrationEnv, redact } from './env.ts'
import {
  extraGrants,
  grantCatalogSql,
  grantsFromCatalog,
  grantsMissingOnDestination,
  revokeStatement,
  type Grant,
} from './grants.ts'
import { prepareSchemaDump, restoreScript } from './prepare-schema.ts'
import { irelandProjectRef, sydneyProjectRef } from './projects.ts'
import { openSession } from './session.ts'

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
    await restoreDump(dumpDir, sourceDb, destinationDb, env.secrets)
  } catch (error) {
    throw new Error(redact(error instanceof Error ? error.message : 'The restore failed.', env.secrets))
  }
}

async function restoreDump(dumpDir: string, sourceDb: DirectDatabase, destinationDb: DirectDatabase, secrets: string[]): Promise<void> {
  const files = await preparedFiles(dumpDir)
  const source = await openSession(sourceDb, { readOnly: true, applicationName: 'sydney-grant-source', secrets })
  let sourceGrants: Grant[]
  try {
    const listed = await source.query(grantCatalogSql)
    sourceGrants = grantsFromCatalog(listed.rows[0]?.grants)
  } finally {
    await source.end().catch(() => undefined)
  }
  const grantOutput = join(dumpDir, 'grants-on-dest.json')
  const probeFile = join(dumpDir, 'restore-probe.sql')
  await writeFile(probeFile, restoreScript(files, {
    ending: 'ROLLBACK',
    grantOutput: psqlPath(grantOutput),
    grantQuery: `${grantCatalogSql};`,
  }), { mode: 0o600 })
  await runPsql(dumpDir, destinationDb, probeFile, secrets)
  const destinationGrants = grantsFromCatalog(JSON.parse(await readFile(grantOutput, 'utf8')))
  const missing = grantsMissingOnDestination(sourceGrants, destinationGrants)
  if (missing.length > 0) {
    const sample = missing.slice(0, 15).map(grant => `${grant.kind} ${grant.schema}.${grant.name} ${grant.grantee} ${grant.privilege}`)
    throw new Error(`The destination is missing ${missing.length} grants the source has. Nothing was committed: ${sample.join('; ')}`)
  }
  const revokeSql = extraGrants(sourceGrants, destinationGrants).map(revokeStatement).sort().join('\n')
  const revokeFile = join(dumpDir, 'revoke-extra-grants.sql')
  await writeFile(revokeFile, revokeSql === '' ? 'select 1;\n' : `${revokeSql}\n`, { mode: 0o600 })
  const restoreFile = join(dumpDir, 'restore.sql')
  await writeFile(restoreFile, restoreScript(files, {
    ending: 'COMMIT',
    revoke: psqlPath(revokeFile),
  }), { mode: 0o600 })
  await chmod(restoreFile, 0o600)
  await runPsql(dumpDir, destinationDb, restoreFile, secrets)
  process.stdout.write(`Sydney restore committed in one transaction. Revoked ${revokeSql === '' ? 0 : revokeSql.split('\n').length} destination-only grants.\n`)
  await rm(grantOutput, { force: true })
}

async function preparedFiles(dumpDir: string): Promise<{
  schema: string
  extras: string
  history: string
  dataApp: string
  dataAuth: string
  migrations: string
}> {
  const schemaFile = join(dumpDir, 'schema-restore.sql')
  const historyFile = join(dumpDir, 'history-schema.sql')
  await writeFile(schemaFile, prepareSchemaDump(await readFile(join(dumpDir, 'schema.sql'), 'utf8')), { mode: 0o600 })
  await writeFile(historyFile, historySql, { mode: 0o600 })
  await chmod(schemaFile, 0o600)
  await chmod(historyFile, 0o600)
  return {
    schema: psqlPath(schemaFile),
    extras: psqlPath(join(dumpDir, 'schema-extras.sql')),
    history: psqlPath(historyFile),
    dataApp: psqlPath(join(dumpDir, 'data-app.sql')),
    dataAuth: psqlPath(join(dumpDir, 'data-auth.sql')),
    migrations: psqlPath(join(dumpDir, 'data-migrations.sql')),
  }
}

async function runPsql(dumpDir: string, database: DirectDatabase, file: string, secrets: string[]): Promise<void> {
  const passFile = join(dumpDir, '.pgpass-dest')
  await writeFile(passFile, pgPassLine(database), { mode: 0o600 })
  try {
    await runCommand('psql', ['-v', 'ON_ERROR_STOP=1', '-f', file], clientEnvironment(database, passFile, false), secrets)
  } finally {
    await rm(passFile, { force: true })
  }
}

function psqlPath(file: string): string {
  if (/[\s'"]/.test(file)) throw new Error('The dump path cannot contain spaces or quotes.')
  return file
}
