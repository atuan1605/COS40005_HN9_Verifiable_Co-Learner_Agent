// Grants the platform adds while tables are created, and that the source no longer has.
// Revoking only destination-only grants is what made the rehearsal match.

export type GrantKind = 'table' | 'routine' | 'sequence' | 'schema'

export interface Grant {
  kind: GrantKind
  schema: string
  name: string
  args: string
  grantee: string
  privilege: string
}

const privileges = new Set([
  'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER',
  'EXECUTE', 'USAGE', 'CREATE', 'TEMPORARY', 'TEMP', 'ALL', 'MAINTAIN',
])

// One catalogue for the source (read before the restore) and for Sydney
// (read inside the restore transaction, then rolled back). The committing
// restore revokes only the grants that appear on Sydney and not on the source.
export const grantCatalogSql = `
select coalesce(json_agg(row_to_json(g)), '[]'::json) as grants
from (
  select 'table'::text as kind, table_schema::text as schema, table_name::text as name, ''::text as args,
         grantee::text, privilege_type::text as privilege
  from information_schema.role_table_grants
  where table_schema in ('public', 'private')
     or (table_schema = 'storage' and table_name in ('buckets', 'objects'))
  union all
  select 'routine'::text, n.nspname::text, p.proname::text, pg_get_function_identity_arguments(p.oid)::text,
         coalesce(r.rolname, 'PUBLIC')::text, acl.privilege_type::text
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
  left join pg_roles r on r.oid = acl.grantee
  where n.nspname in ('public', 'private')
    and p.prokind = 'f'
  union all
  select 'sequence'::text, n.nspname::text, c.relname::text, ''::text,
         coalesce(r.rolname, 'PUBLIC')::text, acl.privilege_type::text
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(coalesce(c.relacl, acldefault('S', c.relowner))) acl
  left join pg_roles r on r.oid = acl.grantee
  where c.relkind = 'S'
    and n.nspname in ('public', 'private')
  union all
  select 'schema'::text, n.nspname::text, ''::text, ''::text,
         coalesce(r.rolname, 'PUBLIC')::text, acl.privilege_type::text
  from pg_namespace n
  cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) acl
  left join pg_roles r on r.oid = acl.grantee
  where n.nspname in ('public', 'private')
) g
`

export const tableGrantSql = `
select table_schema as schema, table_name as name, grantee, privilege_type as privilege
from information_schema.role_table_grants
where table_schema in ('public', 'private')
   or (table_schema = 'storage' and table_name in ('buckets', 'objects'))
order by 1, 2, 3, 4
`

export const sequenceGrantSql = `
select n.nspname as schema, c.relname as name,
       coalesce(r.rolname, 'PUBLIC') as grantee,
       acl.privilege_type as privilege
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join lateral aclexplode(coalesce(c.relacl, acldefault('S', c.relowner))) acl
left join pg_roles r on r.oid = acl.grantee
where c.relkind = 'S'
  and n.nspname in ('public', 'private')
order by 1, 2, 3, 4
`

export const schemaGrantSql = `
select n.nspname as schema, coalesce(r.rolname, 'PUBLIC') as grantee,
       acl.privilege_type as privilege
from pg_namespace n
cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) acl
left join pg_roles r on r.oid = acl.grantee
where n.nspname in ('public', 'private')
order by 1, 2, 3
`

export const routineGrantSql = `
select n.nspname as schema, p.proname as name,
       pg_get_function_identity_arguments(p.oid) as args,
       coalesce(r.rolname, 'PUBLIC') as grantee,
       acl.privilege_type as privilege
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
left join pg_roles r on r.oid = acl.grantee
where n.nspname in ('public', 'private')
  and p.prokind = 'f'
order by 1, 2, 3, 4, 5
`

const grantKinds = new Set<GrantKind>(['table', 'routine', 'sequence', 'schema'])

export function grantsFromCatalog(value: unknown): Grant[] {
  const rows = Array.isArray(value) ? value : []
  return rows.map(row => {
    if (!row || typeof row !== 'object') throw new Error('The grant catalogue was not a list of grants.')
    const record = row as Record<string, unknown>
    const kind = text(record.kind)
    if (!grantKinds.has(kind as GrantKind)) throw new Error('The grant catalogue named an unexpected grant kind.')
    return {
      kind: kind as GrantKind,
      schema: text(record.schema),
      name: text(record.name),
      args: text(record.args),
      grantee: text(record.grantee),
      privilege: text(record.privilege).toUpperCase(),
    }
  })
}

export function grantsFromRows(kind: GrantKind, rows: readonly Record<string, unknown>[]): Grant[] {
  return rows.map(row => ({
    kind,
    schema: text(row.schema),
    name: text(row.name),
    args: text(row.args),
    grantee: text(row.grantee),
    privilege: text(row.privilege).toUpperCase(),
  }))
}

export function extraGrants(source: readonly Grant[], destination: readonly Grant[]): Grant[] {
  return onlyIn(destination, source)
}

export function grantsMissingOnDestination(source: readonly Grant[], destination: readonly Grant[]): Grant[] {
  return onlyIn(source, destination)
}

export function revokeStatement(grant: Grant): string {
  const privilege = grant.privilege.toUpperCase()
  if (!privileges.has(privilege)) throw new Error('Refusing an unexpected privilege.')
  const who = quoteGrantee(grant.grantee)
  if (grant.kind === 'table') {
    return `REVOKE ${privilege} ON TABLE ${quoteIdent(grant.schema)}.${quoteIdent(grant.name)} FROM ${who};`
  }
  if (grant.kind === 'sequence') {
    return `REVOKE ${privilege} ON SEQUENCE ${quoteIdent(grant.schema)}.${quoteIdent(grant.name)} FROM ${who};`
  }
  if (grant.kind === 'schema') {
    return `REVOKE ${privilege} ON SCHEMA ${quoteIdent(grant.schema)} FROM ${who};`
  }
  return `REVOKE ${privilege} ON FUNCTION ${quoteIdent(grant.schema)}.${quoteIdent(grant.name)}(${assertArgs(grant.args)}) FROM ${who};`
}

function onlyIn(left: readonly Grant[], right: readonly Grant[]): Grant[] {
  const have = new Set(right.map(key))
  const seen = new Set<string>()
  const result: Grant[] = []
  for (const grant of left) {
    const id = key(grant)
    if (have.has(id) || seen.has(id)) continue
    seen.add(id)
    result.push(grant)
  }
  return result
}

function key(grant: Grant): string {
  return [grant.kind, grant.schema, grant.name, grant.args, grant.grantee, grant.privilege.toUpperCase()].join('\0')
}

function quoteIdent(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error('Refusing an unexpected database identifier.')
  return `"${name}"`
}

function quoteGrantee(name: string): string {
  if (name.toUpperCase() === 'PUBLIC') return 'PUBLIC'
  return quoteIdent(name)
}

function assertArgs(args: string): string {
  if (args === '') return ''
  if (!/^[A-Za-z0-9_,"[\] ]+$/.test(args)) {
    throw new Error('Refusing a function signature that is not a plain argument list.')
  }
  return args
}

function text(value: unknown): string {
  if (typeof value === 'string') return value
  if (value == null) return ''
  return String(value)
}
