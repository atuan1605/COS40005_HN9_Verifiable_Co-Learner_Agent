// Read-only dump of the Ireland project. Files stay in ~/colearner-migration/dumps
// (mode 0700), never in this repository. Nothing here links the Supabase CLI.
//
//   npm run dump
//   npm run dump -- --out ~/colearner-migration/dumps --env ~/.colearner-migration.env
//
// PostgreSQL 17 or newer client tools (pg_dump, pg_dumpall) must be on PATH.
// roles.sql is for review and is not restored: the source has no custom roles.

import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { copiedAuthTables } from './catalogue.ts'
import { clientEnvironment, pgPassLine, runCommand } from './command.ts'
import { parseDirectDatabase } from './database-url.ts'
import { assertDumpOutsideRepository } from './dump-dir.ts'
import { defaultEnvPath, loadMigrationEnv, redact } from './env.ts'
import { unexpectedCopyTargets } from './prepare-schema.ts'
import { irelandProjectRef } from './projects.ts'
import { openSession, queryRows } from './session.ts'

const triggerSql = `
select pg_get_triggerdef(t.oid, true) || ';' as stmt
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where not t.tgisinternal
  and n.nspname = 'auth'
  and c.relname = 'users'
order by t.tgname
`

const policySql = `
select format(
  'create policy %I on storage.%I as %s for %s to %s%s%s;',
  pol.polname,
  c.relname,
  case when pol.polpermissive then 'permissive' else 'restrictive' end,
  case pol.polcmd
    when 'r' then 'select'
    when 'a' then 'insert'
    when 'w' then 'update'
    when 'd' then 'delete'
    else 'all'
  end,
  coalesce((
    select string_agg(quote_ident(r.rolname), ', ' order by r.rolname)
    from pg_roles r
    where r.oid = any(pol.polroles) and r.oid <> 0
  ), 'public'),
  case when pol.polqual is not null then format(' using (%s)', pg_get_expr(pol.polqual, pol.polrelid)) else '' end,
  case when pol.polwithcheck is not null then format(' with check (%s)', pg_get_expr(pol.polwithcheck, pol.polrelid)) else '' end
) as stmt
from pg_policy pol
join pg_class c on c.oid = pol.polrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'storage'
order by c.relname, pol.polname
`

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    env: { type: 'string', default: defaultEnvPath },
    out: { type: 'string', default: join(homedir(), 'colearner-migration', 'dumps') },
  },
})

main().catch(error => {
  const message = error instanceof Error ? error.message : 'The dump failed.'
  process.stderr.write(`${message}\n`)
  process.exitCode = 1
})

async function main(): Promise<void> {
  const env = await loadMigrationEnv(values.env)
  const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url))
  const dumpDir = assertDumpOutsideRepository(values.out, repoRoot)
  const source = parseDirectDatabase(env.sourceDbUrl, irelandProjectRef, 'SOURCE_DB_URL')
  await mkdir(dumpDir, { recursive: true, mode: 0o700 })
  await chmod(dumpDir, 0o700)
  const passFile = join(dumpDir, '.pgpass')
  await writeFile(passFile, pgPassLine(source), { mode: 0o600 })
  const dumpEnv = clientEnvironment(source, passFile, true)
  try {
    await runCommand('pg_dumpall', ['--roles-only', '--no-role-passwords', '--file', join(dumpDir, 'roles.sql')], dumpEnv, env.secrets)
    await runCommand('pg_dump', ['--schema-only', '--schema=public', '--schema=private', '--no-owner', '--file', join(dumpDir, 'schema.sql')], dumpEnv, env.secrets)
    await runCommand('pg_dump', ['--data-only', '--schema=public', '--schema=private', '--no-owner', '--file', join(dumpDir, 'data-app.sql')], dumpEnv, env.secrets)
    await runCommand('pg_dump', [
      '--data-only', '--no-owner', '--file', join(dumpDir, 'data-auth.sql'),
      ...copiedAuthTables.flatMap(table => ['--table', `auth.${table}`]),
    ], dumpEnv, env.secrets)
    await runCommand('pg_dump', [
      '--data-only', '--no-owner', '--table=supabase_migrations.schema_migrations',
      '--file', join(dumpDir, 'data-migrations.sql'),
    ], dumpEnv, env.secrets)
    const client = await openSession(source, { readOnly: true, applicationName: 'sydney-dump', secrets: env.secrets })
    try {
      const triggers = await queryRows(client, triggerSql)
      const policies = await queryRows(client, policySql)
      const triggerSqlText = triggers.map(row => String(row.stmt ?? '')).join('\n')
      const policySqlText = policies.map(row => String(row.stmt ?? '')).join('\n')
      if (!/auth\.users/i.test(triggerSqlText)) {
        throw new Error('The dump has no trigger on auth.users, so it stopped before a restore.')
      }
      if (!/create policy/i.test(policySqlText)) {
        throw new Error('The dump has no storage policies, so it stopped before a restore.')
      }
      const extras = `-- Custom trigger on auth.users and storage policies. No managed-schema tables.\n\n${triggerSqlText}\n\n${policySqlText}\n`
      await writeFile(join(dumpDir, 'schema-extras.sql'), extras, { mode: 0o600 })
      process.stdout.write(`auth.users triggers: ${triggers.length}\nstorage policies: ${policies.length}\n`)
    } finally {
      await client.end().catch(() => undefined)
    }
    for (const name of ['roles.sql', 'schema.sql', 'data-app.sql', 'data-auth.sql', 'data-migrations.sql', 'schema-extras.sql']) {
      const file = join(dumpDir, name)
      await chmod(file, 0o600)
      if (name.startsWith('data-')) {
        const unexpected = unexpectedCopyTargets(await readFile(file, 'utf8'))
        if (unexpected.length > 0) throw new Error(`The dump copies tables that stay behind: ${unexpected.join(', ')}`)
      }
    }
    process.stdout.write('Dump files written outside the repository. roles.sql is not restored.\n')
  } catch (error) {
    throw new Error(redact(error instanceof Error ? error.message : 'The dump failed.', env.secrets))
  } finally {
    await rm(passFile, { force: true })
  }
}
