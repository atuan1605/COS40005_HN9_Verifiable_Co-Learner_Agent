import { assertReadOnly } from './guard.ts'
import type { Project } from './project.ts'

// Auth tables the copy includes. Sessions, refresh tokens, MFA claims tied to
// sessions, flow state, one-time tokens, the Auth migration table, and every
// other Auth table stay out of the row counts and the freeze counters.
export const copiedAuthTables = [
  'users',
  'identities',
  'mfa_factors',
  'audit_log_entries',
  'sso_providers',
  'sso_domains',
  'saml_providers',
  'saml_relay_states',
] as const

const copiedAuthList = copiedAuthTables.map(name => `'${name}'`).join(', ')

const countedTablesSql = `
select table_schema as schema, table_name as "table"
from information_schema.tables
where table_type = 'BASE TABLE'
  and (
    table_schema in ('public', 'private')
    or (table_schema = 'storage' and table_name = 'buckets')
    or (table_schema = 'auth' and table_name in (${copiedAuthList}))
  )
order by 1, 2
`

const rlsSql = `
select n.nspname as schema, c.relname as name,
       c.relrowsecurity as enabled, c.relforcerowsecurity as forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'r'
  and (
    n.nspname in ('public', 'private')
    or (n.nspname = 'storage' and c.relname in ('objects', 'buckets'))
  )
order by 1, 2
`

const policiesSql = `
select schemaname as schema, tablename as "table", policyname as name,
       permissive, roles::text as roles, cmd, qual, with_check
from pg_policies
where schemaname in ('public', 'private')
   or (schemaname = 'storage' and tablename in ('objects', 'buckets'))
order by 1, 2, 3
`

const functionsSql = `
select n.nspname as schema, p.proname as name,
       pg_get_function_identity_arguments(p.oid) as args,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'private')
  and p.prokind = 'f'
order by 1, 2, 3
`

const triggersSql = `
select n.nspname as schema, c.relname as "table", t.tgname as name,
       pg_get_triggerdef(t.oid) as definition
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where not t.tgisinternal
  and (
    n.nspname in ('public', 'private')
    or (n.nspname = 'auth' and c.relname = 'users')
  )
order by 1, 2, 3
`

const tableGrantsSql = `
select table_schema as schema, table_name as name, grantee, privilege_type as privilege,
       is_grantable as grantable
from information_schema.role_table_grants
where table_schema in ('public', 'private')
   or (table_schema = 'storage' and table_name in ('buckets', 'objects'))
order by 1, 2, 3, 4
`

const routineGrantsSql = `
select routine_schema as schema, routine_name as name, grantee, privilege_type as privilege,
       is_grantable as grantable
from information_schema.role_routine_grants
where routine_schema in ('public', 'private')
order by 1, 2, 3, 4
`

const sequenceGrantsSql = `
select n.nspname as schema, c.relname as name,
       coalesce(r.rolname, 'PUBLIC') as grantee,
       acl.privilege_type as privilege, acl.is_grantable as grantable
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join lateral aclexplode(coalesce(c.relacl, acldefault('S', c.relowner))) acl
left join pg_roles r on r.oid = acl.grantee
where c.relkind = 'S'
  and n.nspname in ('public', 'private')
order by 1, 2, 3, 4
`

const schemaGrantsSql = `
select n.nspname as schema, coalesce(r.rolname, 'PUBLIC') as grantee,
       acl.privilege_type as privilege, acl.is_grantable as grantable
from pg_namespace n
cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) acl
left join pg_roles r on r.oid = acl.grantee
where n.nspname in ('public', 'private')
order by 1, 2, 3
`

const sequencesSql = `
select schemaname as schema, sequencename as name, last_value, start_value, increment_by
from pg_sequences
where schemaname in ('public', 'private')
order by 1, 2
`

const migrationsSql = `
select version, name, statements, created_by, idempotency_key, rollback
from supabase_migrations.schema_migrations
order by version
`

const decisionChainSql = `select public.verify_decision_chain() as broken_id`

const statsSql = `
select schemaname as schema, relname as "table",
       n_tup_ins as inserts, n_tup_upd as updates, n_tup_del as deletes
from pg_stat_all_tables
where schemaname in ('public', 'private')
   or (schemaname = 'storage' and relname in ('buckets', 'objects'))
   or (schemaname = 'auth' and relname in (${copiedAuthList}))
order by 1, 2
`

const authTimestampSql = `
select max(created_at) as created_at, max(updated_at) as updated_at, max(last_sign_in_at) as last_sign_in_at
from auth.users
`

const storageTimestampSql = `
select max(created_at) as created_at, max(updated_at) as updated_at
from storage.objects
`

const bucketNamesSql = `select name from storage.buckets order by name`

export interface TableName {
  schema: string
  table: string
}

export interface Catalogue {
  rls: Map<string, string>
  policies: Map<string, string>
  functions: Map<string, string>
  triggers: Map<string, string>
  grants: Map<string, string>
  sequences: Map<string, string>
}

export interface MigrationRow {
  version: string
  name: string
  statements: string
  createdBy: string
  idempotencyKey: string
  rollback: string
}

export function fixedStatements(): string[] {
  return [
    countedTablesSql,
    rlsSql,
    policiesSql,
    functionsSql,
    triggersSql,
    tableGrantsSql,
    routineGrantsSql,
    sequenceGrantsSql,
    schemaGrantsSql,
    sequencesSql,
    migrationsSql,
    decisionChainSql,
    statsSql,
    authTimestampSql,
    storageTimestampSql,
    bucketNamesSql,
  ]
}

export function countStatement(tables: TableName[]): string {
  if (!tables.length) return 'select null::text as schema, null::text as "table", 0::int as count where false'
  return tables.map(table => {
    const schema = quoteIdent(table.schema)
    const name = quoteIdent(table.table)
    return `select '${table.schema}' as schema, '${table.table}' as "table", count(*)::int as count from ${schema}.${name}`
  }).join(' union all ')
}

export function assertStatementsReadOnly(statements: string[]): void {
  for (const sql of statements) assertReadOnly(sql)
}

export async function countedTables(project: Project): Promise<TableName[]> {
  const rows = await project.query(countedTablesSql)
  return rows.map(row => ({ schema: text(row.schema), table: text(row.table) }))
}

export async function countRows(project: Project, tables: TableName[]): Promise<Map<string, number>> {
  if (!tables.length) return new Map()
  const rows = await project.query(countStatement(tables))
  const counts = new Map<string, number>()
  for (const row of rows) counts.set(`${text(row.schema)}.${text(row.table)}`, integer(row.count))
  return counts
}

export async function loadCatalogue(project: Project): Promise<Catalogue> {
  const rlsRows = await project.query(rlsSql)
  const policyRows = await project.query(policiesSql)
  const functionRows = await project.query(functionsSql)
  const triggerRows = await project.query(triggersSql)
  const tableGrantRows = await project.query(tableGrantsSql)
  const routineGrantRows = await project.query(routineGrantsSql)
  const sequenceGrantRows = await project.query(sequenceGrantsSql)
  const schemaGrantRows = await project.query(schemaGrantsSql)
  const sequenceRows = await project.query(sequencesSql)
  return {
    rls: mapOf(rlsRows, row => [`${text(row.schema)}.${text(row.name)}`, `enabled=${flag(row.enabled)} forced=${flag(row.forced)}`]),
    policies: mapOf(policyRows, row => [`${text(row.schema)}.${text(row.table)}.${text(row.name)}`, policyFingerprint(row)]),
    functions: mapOf(functionRows, row => [`${text(row.schema)}.${text(row.name)}(${text(row.args)})`, text(row.definition)]),
    triggers: mapOf(triggerRows, row => [`${text(row.schema)}.${text(row.table)}.${text(row.name)}`, text(row.definition)]),
    grants: new Map([
      ...grantEntries(tableGrantRows, 'table'),
      ...grantEntries(routineGrantRows, 'routine'),
      ...grantEntries(sequenceGrantRows, 'sequence'),
      ...schemaGrantEntries(schemaGrantRows),
    ]),
    sequences: mapOf(sequenceRows, row => [`${text(row.schema)}.${text(row.name)}`, sequenceFingerprint(row)]),
  }
}

export async function loadMigrations(project: Project): Promise<MigrationRow[]> {
  const rows = await project.query(migrationsSql)
  return rows.map(row => ({
    version: text(row.version),
    name: text(row.name),
    statements: listText(row.statements),
    createdBy: scalar(row.created_by),
    idempotencyKey: scalar(row.idempotency_key),
    rollback: listText(row.rollback),
  }))
}

export async function loadDecisionChain(project: Project): Promise<Record<string, unknown>[]> {
  return project.query(decisionChainSql)
}

export async function loadWriteCounters(project: Project): Promise<Record<string, unknown>[]> {
  return project.query(statsSql)
}

export async function loadAuthTimestamps(project: Project): Promise<Record<string, unknown>[]> {
  return project.query(authTimestampSql)
}

export async function loadStorageTimestamps(project: Project): Promise<Record<string, unknown>[]> {
  return project.query(storageTimestampSql)
}

export async function loadBucketNames(project: Project): Promise<string[]> {
  const rows = await project.query(bucketNamesSql)
  return rows.map(row => text(row.name))
}

export function isMissingRelation(error: unknown): boolean {
  const code = errorCode(error)
  if (code === '42P01' || code === '3F000') return true
  const message = error instanceof Error ? error.message : ''
  return message.includes('schema_migrations') && message.includes('does not exist')
}

export function isMissingFunction(error: unknown): boolean {
  if (errorCode(error) === '42883') return true
  const message = error instanceof Error ? error.message : ''
  return message.includes('verify_decision_chain') && message.includes('does not exist')
}

export function isPermissionDenied(error: unknown): boolean {
  return errorCode(error) === '42501'
}

function grantEntries(rows: Record<string, unknown>[], kind: string): Array<[string, string]> {
  return rows.map(row => [
    `${kind} ${text(row.schema)}.${text(row.name)} ${text(row.grantee)} ${text(row.privilege)}`,
    `grantable=${flag(row.grantable)}`,
  ])
}

function schemaGrantEntries(rows: Record<string, unknown>[]): Array<[string, string]> {
  return rows.map(row => [
    `schema ${text(row.schema)} ${text(row.grantee)} ${text(row.privilege)}`,
    `grantable=${flag(row.grantable)}`,
  ])
}

function policyFingerprint(row: Record<string, unknown>): string {
  return JSON.stringify({
    permissive: scalar(row.permissive),
    roles: scalar(row.roles),
    cmd: scalar(row.cmd),
    qual: scalar(row.qual),
    withCheck: scalar(row.with_check),
  })
}

function sequenceFingerprint(row: Record<string, unknown>): string {
  return `last=${scalar(row.last_value)} start=${scalar(row.start_value)} increment=${scalar(row.increment_by)}`
}

function mapOf(rows: Record<string, unknown>[], entry: (row: Record<string, unknown>) => [string, string]): Map<string, string> {
  return new Map(rows.map(entry))
}

function quoteIdent(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error('The database returned an unexpected identifier.')
  return `"${name}"`
}

function text(value: unknown): string {
  if (typeof value === 'string') return value
  if (value == null) return ''
  return String(value)
}

function scalar(value: unknown): string {
  if (value == null) return 'null'
  if (typeof value === 'bigint') return value.toString()
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string') return String(value)
  return JSON.stringify(value)
}

function flag(value: unknown): string {
  if (value === true || value === 't' || value === 'true' || value === 'YES') return 'true'
  if (value === false || value === 'f' || value === 'false' || value === 'NO') return 'false'
  return scalar(value)
}

function listText(value: unknown): string {
  if (value == null) return 'null'
  if (Array.isArray(value)) return JSON.stringify(value.map(item => scalar(item)))
  return scalar(value)
}

function integer(value: unknown): number {
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isInteger(number)) throw new Error('Expected an integer from the database.')
  return number
}

function errorCode(error: unknown): string {
  if (typeof error === 'object' && error && 'code' in error && error.code != null) return String(error.code)
  return ''
}
