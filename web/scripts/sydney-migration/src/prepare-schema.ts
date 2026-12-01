import { copiedAuthTables } from './catalogue.ts'

// pg_dump records default privileges for supabase_admin. The postgres login cannot
// apply those, and the first rehearsal restore rolled back on them. The postgres
// role's own default privileges stay: that login can apply them.
const supabaseAdminDefault = /^ALTER DEFAULT PRIVILEGES FOR ROLE "?supabase_admin"?\b/i

const allowedCopy = new Set<string>([
  ...copiedAuthTables.map(table => `auth.${table}`),
  'supabase_migrations.schema_migrations',
])

export function restoreScript(files: {
  schema: string
  extras: string
  history: string
  dataApp: string
  dataAuth: string
  migrations: string
}, options: { ending: 'COMMIT' | 'ROLLBACK', grantOutput?: string, grantQuery?: string, revoke?: string }): string {
  const probe = options.grantOutput
    ? `\\pset tuples_only on\n\\pset format unaligned\n\\o ${options.grantOutput}\n${options.grantQuery ?? ''}\n\\o\n`
    : ''
  const revoke = options.revoke
    ? `SET session_replication_role = origin;\n\\i ${options.revoke}\n`
    : ''
  const script = `\\set ON_ERROR_STOP on
BEGIN;
\\i ${files.schema}
SELECT pg_catalog.set_config('search_path', 'public', false);
\\i ${files.extras}
\\i ${files.history}
SET session_replication_role = replica;
\\i ${files.dataApp}
\\i ${files.dataAuth}
\\i ${files.migrations}
${probe}${revoke}${options.ending};
`
  if (script.includes('roles.sql')) throw new Error('The restore must not apply roles.sql.')
  if (options.ending === 'COMMIT' && script.includes('ROLLBACK')) throw new Error('The committing restore must not roll back.')
  return script
}

export function prepareSchemaDump(sql: string): string {
  const kept = sql.split('\n').filter(line => !supabaseAdminDefault.test(line))
  return kept.join('\n')
    .replace(/^CREATE SCHEMA public;\s*$/m, 'CREATE SCHEMA IF NOT EXISTS public;')
    .replace(/^CREATE SCHEMA private;\s*$/m, 'CREATE SCHEMA IF NOT EXISTS private;')
}

export function unexpectedCopyTargets(sql: string): string[] {
  const names = [...sql.matchAll(/^COPY\s+(\S+)\s+\(/gm)].map(match => match[1] ?? '')
  return names.filter(name => {
    const schema = name.split('.')[0]
    if (schema === 'public' || schema === 'private') return false
    return !allowedCopy.has(name)
  })
}
