import { mkdtemp, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'
import { assertStatementsReadOnly, countStatement, fixedStatements } from '../src/catalogue.ts'
import { checkParity, compareSnapshots, takeSnapshot, type FreezeSnapshot } from '../src/parity.ts'
import { readOnlyProject, type Project, type StoredObject } from '../src/project.ts'
import { formatReport } from '../src/report.ts'
import { readSnapshot, writeSnapshot } from '../src/snapshot-file.ts'

const abc = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'

const chain = `create function public.verify_decision_chain() returns bigint language sql as $$ select null::bigint $$;`

const migrationTable = `
create schema supabase_migrations;
create table supabase_migrations.schema_migrations (
  version text primary key,
  statements text[],
  name text,
  created_by text,
  idempotency_key text,
  rollback text[]
);
`

async function database(sql: string): Promise<PGlite> {
  const db = new PGlite()
  if (sql.trim()) await db.exec(sql)
  return db
}

async function asProject(db: PGlite, objects: StoredObject[] = []): Promise<Project> {
  return readOnlyProject({
    async query(sql) {
      const result = await db.query<Record<string, unknown>>(sql)
      return { rows: result.rows }
    },
    close: () => db.close(),
  }, async () => objects)
}

it('reports exact row counts and skips the auth tables that are not copied', async () => {
  const shared = `
    create schema auth;
    create table auth.sessions (id int);
    create table auth.refresh_tokens (id int);
    create table auth.mfa_amr_claims (id int);
    create table auth.flow_state (id int);
    create table auth.one_time_tokens (id int);
    create table auth.schema_migrations (version text);
    create table auth.users (id int);
    create table auth.identities (id int);
    create table auth.mfa_factors (id int);
    create table auth.mfa_challenges (id int);
    create table public.students (id int);
    create table public.evidence (id int);
    create table public.notes (id int);
    ${chain}
  `
  const sourceDb = await database(`
    ${shared}
    insert into auth.sessions (id) values (1);
    insert into auth.refresh_tokens (id) values (1);
    insert into auth.mfa_amr_claims (id) values (1);
    insert into auth.flow_state (id) values (1);
    insert into auth.one_time_tokens (id) values (1);
    insert into auth.schema_migrations (version) values ('1');
    insert into auth.mfa_factors (id) values (1);
    insert into auth.mfa_challenges (id) values (1), (2), (3), (4);
    insert into public.students (id) values (1), (2);
    insert into public.evidence (id) values (1), (2), (3);
  `)
  const destinationDb = await database(`
    ${shared}
    insert into public.notes (id) values (1);
  `)
  const source = await asProject(sourceDb)
  const destination = await asProject(destinationDb)
  try {
    const report = await checkParity(source, destination)
    expect(report.rowCounts).toContainEqual({ schema: 'public', table: 'students', source: 2, destination: 0 })
    expect(report.rowCounts).toContainEqual({ schema: 'public', table: 'evidence', source: 3, destination: 0 })
    expect(report.rowCounts).toContainEqual({ schema: 'public', table: 'notes', source: 0, destination: 1 })
    expect(report.rowCounts).toContainEqual({ schema: 'auth', table: 'mfa_factors', source: 1, destination: 0 })
    expect(report.rowCounts).toContainEqual({ schema: 'auth', table: 'users', source: 0, destination: 0 })
    expect(report.rowCounts).toContainEqual({ schema: 'auth', table: 'identities', source: 0, destination: 0 })
    for (const skipped of ['sessions', 'refresh_tokens', 'mfa_amr_claims', 'flow_state', 'one_time_tokens', 'schema_migrations', 'mfa_challenges']) {
      expect(report.rowCounts.some(row => row.schema === 'auth' && row.table === skipped)).toBe(false)
    }
    expect(report.differences.filter(difference => difference.kind === 'row-count')).toEqual([
      { kind: 'row-count', name: 'auth.mfa_factors', detail: 'source 1, destination 0' },
      { kind: 'row-count', name: 'public.evidence', detail: 'source 3, destination 0' },
      { kind: 'row-count', name: 'public.notes', detail: 'source 0, destination 1' },
      { kind: 'row-count', name: 'public.students', detail: 'source 2, destination 0' },
    ])
  } finally {
    await source.close()
    await destination.close()
  }
})

it('lists every catalogue difference', async () => {
  const shared = `
    create table public.students (id int);
    create role anon;
    create sequence public.student_number;
  `
  const sourceDb = await database(`
    ${shared}
    alter table public.students enable row level security;
    create policy own on public.students for select using (true);
    create function public.touch() returns trigger language plpgsql as $$ begin return new; end $$;
    create trigger assign_student_number before update on public.students for each row execute function public.touch();
    grant select on public.students to anon;
    grant select on sequence public.student_number to anon;
    create schema private;
    grant usage on schema private to anon;
    create function public.answer() returns int language sql as $$ select 1 $$;
    select setval('public.student_number', 4);
    ${chain}
  `)
  const destinationDb = await database(`
    ${shared}
    select setval('public.student_number', 5);
    create function public.answer() returns int language sql as $$ select 2 $$;
    ${chain}
  `)
  const source = await asProject(sourceDb)
  const destination = await asProject(destinationDb)
  try {
    const report = await checkParity(source, destination)
    expect(report.differences).toContainEqual({ kind: 'policy', name: 'public.students.own', detail: 'only on source' })
    expect(report.differences).toContainEqual({ kind: 'function', name: 'public.touch()', detail: 'only on source' })
    expect(report.differences).toContainEqual({ kind: 'trigger', name: 'public.students.assign_student_number', detail: 'only on source' })
    expect(report.differences).toContainEqual({ kind: 'grant', name: 'table public.students anon SELECT', detail: 'only on source' })
    expect(report.differences).toContainEqual({ kind: 'grant', name: 'sequence public.student_number anon SELECT', detail: 'only on source' })
    expect(report.differences).toContainEqual({ kind: 'grant', name: 'schema private anon USAGE', detail: 'only on source' })
    const answer = report.differences.find(difference => difference.kind === 'function' && difference.name === 'public.answer()')
    expect(answer?.detail).toContain('select 1')
    expect(answer?.detail).toContain('select 2')
    const rls = report.differences.find(difference => difference.kind === 'rls' && difference.name === 'public.students')
    expect(rls?.detail).toContain('enabled=true')
    expect(rls?.detail).toContain('enabled=false')
    const sequence = report.differences.find(difference => difference.kind === 'sequence')
    expect(sequence?.name).toBe('public.student_number')
    expect(sequence?.detail).toContain('last=4')
    expect(sequence?.detail).toContain('last=5')
    expect(report.differences.some(difference => difference.kind === 'row-count')).toBe(false)
  } finally {
    await source.close()
    await destination.close()
  }
})

it('compares migration history record by record', async () => {
  const sourceDb = await database(`
    ${migrationTable}
    insert into supabase_migrations.schema_migrations (version, statements, name, created_by)
    values
      ('20261101021635', array['create table public.students (id int)'], 'create_students', 'postgres'),
      ('20261101041831', array['create table public.conversations (id int)'], 'create_conversations', 'postgres');
    ${chain}
  `)
  const destinationDb = await database(`
    ${migrationTable}
    insert into supabase_migrations.schema_migrations (version, statements, name, created_by)
    values
      ('20261101021635', array['create table public.students (id bigint)'], 'create_students', 'postgres'),
      ('20261199999999', array['alter table public.students add column extra int'], 'future_change', 'postgres');
    ${chain}
  `)
  const source = await asProject(sourceDb)
  const destination = await asProject(destinationDb)
  try {
    const report = await checkParity(source, destination)
    expect(report.differences.filter(difference => difference.kind === 'migration')).toEqual([
      { kind: 'migration', name: '20261101021635', detail: 'statements differ' },
      { kind: 'migration', name: '20261101041831', detail: 'only on source (create_conversations)' },
      { kind: 'migration', name: '20261199999999', detail: 'only on destination (future_change)' },
    ])
  } finally {
    await source.close()
    await destination.close()
  }
})

it('compares storage objects by size and sha256', async () => {
  const shared = `create table public.students (id int); ${chain}`
  const same: StoredObject = { bucket: 'course-images', path: 'same.png', size: 3, sha256: abc }
  const source = await asProject(await database(shared), [
    same,
    { bucket: 'course-images', path: 'a.png', size: 3, sha256: abc },
  ])
  const destination = await asProject(await database(shared), [
    same,
    { bucket: 'student-files', path: 'b.txt', size: 2, sha256: '8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4' },
  ])
  try {
    const report = await checkParity(source, destination)
    expect(report.differences.filter(difference => difference.kind === 'storage')).toEqual([
      { kind: 'storage', name: 'course-images/a.png', detail: `only on source (size 3, sha256 ${abc})` },
      { kind: 'storage', name: 'student-files/b.txt', detail: 'only on destination (size 2, sha256 8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4)' },
    ])
    expect(report.storageObjects).toEqual([
      { bucket: 'course-images', path: 'a.png', source: { size: 3, sha256: abc }, destination: null },
      { bucket: 'course-images', path: 'same.png', source: { size: 3, sha256: abc }, destination: { size: 3, sha256: abc } },
      { bucket: 'student-files', path: 'b.txt', source: null, destination: { size: 2, sha256: '8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4' } },
    ])
  } finally {
    await source.close()
    await destination.close()
  }
})

it('reports a broken decision chain on the destination', async () => {
  const source = await asProject(await database(chain))
  const destination = await asProject(await database(`create function public.verify_decision_chain() returns bigint language sql as $$ select 7::bigint $$;`))
  try {
    const report = await checkParity(source, destination)
    expect(report.decisionChain).toEqual({ holds: false, firstBrokenId: '7', error: null })
    expect(report.differences).toContainEqual({
      kind: 'decision-chain',
      name: 'verify_decision_chain',
      detail: 'first broken row 7',
    })
    expect(report.equal).toBe(false)
  } finally {
    await source.close()
    await destination.close()
  }
})

it('reports a missing decision chain on the destination', async () => {
  const source = await asProject(await database(''))
  const destination = await asProject(await database(''))
  try {
    const report = await checkParity(source, destination)
    expect(report.decisionChain).toEqual({
      holds: false,
      firstBrokenId: null,
      error: 'verify_decision_chain() does not exist on the destination',
    })
    expect(report.equal).toBe(false)
  } finally {
    await source.close()
    await destination.close()
  }
})

it('accepts an exact copy and ignores auth sessions', async () => {
  const shared = `
    create schema auth;
    create schema storage;
    create table auth.users (id int, created_at timestamptz, updated_at timestamptz, last_sign_in_at timestamptz);
    create table auth.sessions (id int);
    create table auth.identities (id int);
    create table public.students (id int);
    create table storage.buckets (name text);
    create table storage.objects (name text, created_at timestamptz, updated_at timestamptz);
    insert into public.students (id) values (1);
    insert into auth.identities (id) values (1);
    ${chain}
    ${migrationTable}
    insert into supabase_migrations.schema_migrations (version, statements, name, created_by)
    values ('20261101021635', array['create table public.students (id int)'], 'create_students', 'postgres');
  `
  const object: StoredObject = { bucket: 'course-images', path: 'a.png', size: 3, sha256: abc }
  const source = await asProject(await database(`${shared} insert into auth.sessions (id) values (1), (2), (3);`), [object])
  const destination = await asProject(await database(shared), [object])
  try {
    // PGlite publishes n_tup_ins a query late, so the first read settles the counters.
    await takeSnapshot(source)
    const before = await takeSnapshot(source)
    const report = await checkParity(source, destination)
    const after = await takeSnapshot(source)
    expect(report.equal).toBe(true)
    expect(report.decisionChain).toEqual({ holds: true, firstBrokenId: null, error: null })
    expect(report.rowCounts).toContainEqual({ schema: 'public', table: 'students', source: 1, destination: 1 })
    expect(report.rowCounts.some(row => row.table === 'sessions')).toBe(false)
    expect(report.storageObjects).toEqual([
      { bucket: 'course-images', path: 'a.png', source: { size: 3, sha256: abc }, destination: { size: 3, sha256: abc } },
    ])
    expect(compareSnapshots(before, after)).toEqual({ equal: true, differences: [] })
    const text = formatReport(report, { equal: true, differences: [] })
    expect(text).toContain('Parity: exact copy')
    expect(text).toContain('public.students  source 1  destination 1')
    expect(text).toContain(`course-images/a.png  source size 3, sha256 ${abc}  destination size 3, sha256 ${abc}`)
    expect(text).toContain('Decision chain')
    expect(text).toContain('holds')
    expect(text).toContain('Source write counters: unchanged')
    expect(text).not.toContain('auth.sessions')
  } finally {
    await source.close()
    await destination.close()
  }
})

it('keeps a storage failure from inventing object differences', async () => {
  const sourceDb = await database(chain)
  const destinationDb = await database(chain)
  const source = await asProject(sourceDb)
  const destination = await asProject(destinationDb)
  const failing: Project = {
    query: sql => source.query(sql),
    storageObjects: async () => {
      throw new Error('Storage list failed for bucket course-images (401).')
    },
    close: () => source.close(),
  }
  try {
    const report = await checkParity(failing, destination)
    expect(report.differences).toEqual([
      { kind: 'storage', name: 'source', detail: 'Storage list failed for bucket course-images (401).' },
    ])
  } finally {
    await destination.close()
    await sourceDb.close()
  }
})

it('refuses a write and leaves the row count unchanged', async () => {
  const db = await database('create table public.students (id int);')
  const project = await asProject(db)
  await expect(project.query('insert into public.students (id) values (1)')).rejects.toThrow(/only reads/)
  await expect(project.query('with written as (insert into public.students (id) values (1) returning id) select * from written')).rejects.toThrow(/only reads/)
  await expect(db.exec('insert into public.students (id) values (1)')).rejects.toThrow(/read-only/)
  const rows = await project.query('select count(*)::int as count from public.students')
  expect(rows[0]?.count).toBe(0)
  await project.close()
})

it('records write counters and the latest auth and storage timestamps', async () => {
  const db = await database(`
    create schema auth;
    create schema storage;
    create table auth.users (id int, created_at timestamptz, updated_at timestamptz, last_sign_in_at timestamptz);
    create table auth.sessions (id int);
    create table public.students (id int);
    create table storage.buckets (name text);
    create table storage.objects (name text, created_at timestamptz, updated_at timestamptz);
    insert into auth.sessions (id) values (1);
    insert into auth.users (id, created_at, updated_at, last_sign_in_at)
    values (1, '2026-01-01T00:00:00Z', '2026-01-03T00:00:00Z', null);
    insert into storage.objects (name, created_at, updated_at)
    values ('a.png', '2026-03-01T00:00:00Z', '2026-03-02T00:00:00Z');
    insert into public.students (id) values (1);
  `)
  const project = await asProject(db)
  try {
    const snapshot = await takeSnapshot(project)
    expect(snapshot.latestAuthUserAt).toBe('2026-01-03T00:00:00.000Z')
    expect(snapshot.latestStorageObjectAt).toBe('2026-03-02T00:00:00.000Z')
    expect(snapshot.tables.some(row => row.schema === 'public' && row.table === 'students' && Number.isInteger(row.inserts))).toBe(true)
    expect(snapshot.tables.some(row => row.table === 'sessions')).toBe(false)
    expect(snapshot.tables.some(row => row.schema === 'storage' && row.table === 'objects')).toBe(true)
  } finally {
    await project.close()
  }
})

it('reports a change in write counters or timestamps', () => {
  const earlier: FreezeSnapshot = {
    tables: [{ schema: 'public', table: 'students', inserts: 4, updates: 1, deletes: 0 }],
    latestAuthUserAt: '2026-01-01T00:00:00.000Z',
    latestStorageObjectAt: '2026-03-01T00:00:00.000Z',
  }
  const later: FreezeSnapshot = {
    tables: [
      { schema: 'public', table: 'notes', inserts: 1, updates: 0, deletes: 0 },
      { schema: 'public', table: 'students', inserts: 5, updates: 1, deletes: 0 },
    ],
    latestAuthUserAt: '2026-01-02T00:00:00.000Z',
    latestStorageObjectAt: null,
  }
  expect(compareSnapshots(earlier, later)).toEqual({
    equal: false,
    differences: [
      'public.notes is missing from the earlier snapshot',
      'public.students inserts 4 -> 5',
      'latest auth user timestamp 2026-01-01T00:00:00.000Z -> 2026-01-02T00:00:00.000Z',
      'latest storage object timestamp 2026-03-01T00:00:00.000Z -> null',
    ],
  })
  expect(compareSnapshots(earlier, earlier)).toEqual({ equal: true, differences: [] })
})

it('sends only read statements', () => {
  expect(() => assertStatementsReadOnly(fixedStatements())).not.toThrow()
  expect(() => assertStatementsReadOnly([
    countStatement([{ schema: 'public', table: 'students' }, { schema: 'auth', table: 'users' }]),
  ])).not.toThrow()
})

it('round-trips a freeze snapshot and refuses a connection string', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'parity-snapshot-'))
  const path = join(directory, 'freeze.json')
  const snapshot: FreezeSnapshot = {
    tables: [{ schema: 'public', table: 'students', inserts: 4, updates: 0, deletes: 0 }],
    latestAuthUserAt: '2026-01-03T00:00:00.000Z',
    latestStorageObjectAt: null,
  }
  await writeSnapshot(path, snapshot)
  expect((await stat(path)).mode & 0o777).toBe(0o600)
  expect(await readSnapshot(path)).toEqual(snapshot)
  const { writeFile } = await import('node:fs/promises')
  await writeFile(path, 'postgresql://postgres:supersecretpassword@example.com/postgres\n')
  await expect(readSnapshot(path)).rejects.toThrow('The snapshot file is not a freeze snapshot.')
})
