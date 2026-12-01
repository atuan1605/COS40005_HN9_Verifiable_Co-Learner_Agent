import { expect, it } from 'vitest'
import { parseDirectDatabase } from '../src/database-url.ts'
import { assertDumpOutsideRepository } from '../src/dump-dir.ts'
import { extraGrants, grantsFromCatalog, grantsMissingOnDestination, revokeStatement, type Grant } from '../src/grants.ts'
import { prepareSchemaDump, restoreScript, unexpectedCopyTargets } from '../src/prepare-schema.ts'
import { irelandProjectRef, sydneyProjectRef } from '../src/projects.ts'

const schema = `
CREATE SCHEMA public;
CREATE SCHEMA private;
GRANT SELECT ON TABLE public.students TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE "supabase_admin" IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
`

it('commits the grant cleanup in the same transaction that loads the rows', () => {
  const files = {
    schema: '/tmp/schema-restore.sql',
    extras: '/tmp/schema-extras.sql',
    history: '/tmp/history-schema.sql',
    dataApp: '/tmp/data-app.sql',
    dataAuth: '/tmp/data-auth.sql',
    migrations: '/tmp/data-migrations.sql',
  }
  const committed = restoreScript(files, { ending: 'COMMIT', revoke: '/tmp/revoke-extra-grants.sql' })
  const probe = restoreScript(files, { ending: 'ROLLBACK', grantOutput: '/tmp/grants-on-dest.json', grantQuery: 'select 1;' })
  expect(committed.indexOf('\\i /tmp/revoke-extra-grants.sql')).toBeLessThan(committed.indexOf('COMMIT;'))
  expect(committed).not.toContain('ROLLBACK')
  expect(probe.trimEnd().endsWith('ROLLBACK;')).toBe(true)
  expect(probe).not.toContain('COMMIT;')
})

it('drops the supabase_admin default privileges and keeps the schemas creatable', () => {
  expect(prepareSchemaDump(schema)).toBe(`
CREATE SCHEMA IF NOT EXISTS public;
CREATE SCHEMA IF NOT EXISTS private;
GRANT SELECT ON TABLE public.students TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;
`)
})

it('names a copied auth or migration table and rejects a session table', () => {
  const sql = `
COPY public.students (id) FROM stdin;
COPY auth.users (id) FROM stdin;
COPY auth.sessions (id) FROM stdin;
COPY supabase_migrations.schema_migrations (version) FROM stdin;
`
  expect(unexpectedCopyTargets(sql)).toEqual(['auth.sessions'])
})

it('refuses a dump directory inside the repository', () => {
  expect(() => assertDumpOutsideRepository('/work/web/scripts', '/work')).toThrow(/outside the repository/)
  expect(assertDumpOutsideRepository('/tmp/colearner-migration/dumps', '/work')).toBe('/tmp/colearner-migration/dumps')
})

it('accepts only the direct postgres URL of the named project', () => {
  const url = `postgresql://postgres:secret@db.${sydneyProjectRef}.supabase.co:5432/postgres`
  expect(parseDirectDatabase(url, sydneyProjectRef, 'DEST_DB_URL').host).toBe(`db.${sydneyProjectRef}.supabase.co`)
  expect(() => parseDirectDatabase(url, irelandProjectRef, 'SOURCE_DB_URL')).toThrow(/direct host/)
  expect(() => parseDirectDatabase(
    `postgresql://postgres:secret@db.${sydneyProjectRef}.supabase.co:6543/postgres`,
    sydneyProjectRef,
    'DEST_DB_URL',
  )).toThrow(/5432/)
})

it('reads a grant catalogue and revokes a privilege only the destination has', () => {
  const shared = grantsFromCatalog([{ kind: 'table', schema: 'public', name: 'students', args: '', grantee: 'service_role', privilege: 'select' }])[0] as Grant
  const extra: Grant = { kind: 'table', schema: 'public', name: 'students', args: '', grantee: 'anon', privilege: 'SELECT' }
  const routine: Grant = { kind: 'routine', schema: 'public', name: 'set_student_number', args: 'text, uuid, text', grantee: 'anon', privilege: 'EXECUTE' }
  expect(extraGrants([shared], [shared, extra, routine])).toEqual([extra, routine])
  expect(grantsMissingOnDestination([shared, extra], [shared])).toEqual([extra])
  expect(revokeStatement(extra)).toBe('REVOKE SELECT ON TABLE "public"."students" FROM "anon";')
  expect(revokeStatement(routine)).toBe('REVOKE EXECUTE ON FUNCTION "public"."set_student_number"(text, uuid, text) FROM "anon";')
  expect(revokeStatement({ ...extra, grantee: 'PUBLIC', kind: 'schema', name: '' })).toBe('REVOKE SELECT ON SCHEMA "public" FROM PUBLIC;')
  expect(() => revokeStatement({ ...extra, privilege: 'DROP' })).toThrow(/privilege/)
  expect(() => revokeStatement({ ...routine, args: 'text); drop table students;--' })).toThrow(/argument list/)
})
