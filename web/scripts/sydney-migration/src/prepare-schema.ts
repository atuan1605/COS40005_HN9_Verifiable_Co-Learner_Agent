import { copiedAuthTables } from './catalogue.ts'

// pg_dump records default privileges for supabase_admin. The postgres login cannot
// apply those, and the first rehearsal restore rolled back on them. The postgres
// role's own default privileges stay: that login can apply them.
const supabaseAdminDefault = /^ALTER DEFAULT PRIVILEGES FOR ROLE "?supabase_admin"?\b/i

const allowedCopy = new Set<string>([
  ...copiedAuthTables.map(table => `auth.${table}`),
  'supabase_migrations.schema_migrations',
])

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
