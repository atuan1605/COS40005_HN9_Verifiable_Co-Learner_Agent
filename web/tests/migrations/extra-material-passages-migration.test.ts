import type { PGlite } from '@electric-sql/pglite'
import { readFile, readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)

async function migrated(): Promise<PGlite> {
  const db = emptyDatabase()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create role supabase_auth_admin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, created_at timestamptz not null default now());
    create function auth.jwt() returns jsonb language sql stable
      as $$ select coalesce(nullif(current_setting('test.jwt', true), ''), '{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean);
    create table storage.objects (id serial primary key, bucket_id text, name text);
    create function storage.foldername(name text) returns text[] language sql
      as $$ select string_to_array(name, '/') $$;
  `)
  for (const name of (await readdir(migrations)).sort().filter(name => name.endsWith('.sql'))) {
    await db.exec(await readFile(new URL(name, migrations), 'utf8'))
  }
  return db
}

// A vector of the model's 384 dimensions pointing mostly along the first axis.
function embedding(first: number, second: number): number[] {
  return [first, second, ...Array<number>(382).fill(0)]
}

const passage = (id: string, vector: number[], page: number | null = 1) =>
  ({ id, section: 'Section ' + id, page, text: 'Text ' + id, embedding: vector })

async function publish(db: PGlite, courseId: string, spec: object[], draft: object[] = spec) {
  await db.query(
    `update public.courses set spec = jsonb_set(spec, '{extraMaterials}', $2::jsonb),
       draft = jsonb_set(spec, '{extraMaterials}', $3::jsonb) where id = $1`,
    [courseId, JSON.stringify(spec), JSON.stringify(draft)],
  )
}

function store(db: PGlite, courseId: string, url: string, passages: object[]) {
  return db.query('select public.replace_extra_material_passages($1, $2, $3, $4::jsonb)',
    [courseId, url, 'Stored title', JSON.stringify(passages)])
}

async function match(db: PGlite, courseId: string, limit = 10) {
  const result = await db.query<{ id: string, url: string, title: string, page: number | null, score: number }>(
    'select * from public.match_extra_material_passages($1, $2::extensions.vector, $3)',
    [courseId, JSON.stringify(embedding(1, 0)), limit])
  return result.rows
}

it('ranks a course\'s published passages by cosine similarity, under the published title', async () => {
  const db = await migrated()
  try {
    await db.exec(`
      insert into public.courses (id, title, spec)
      values ('other', 'Other', '{"courseId": "other", "title": "Other"}');
    `)
    await publish(db, 'intro_python', [{ title: 'Loops', url: '/loops.pdf' }],
      [{ title: 'Loops', url: '/loops.pdf' }, { title: 'Draft only', url: '/draft.pdf' }])
    await publish(db, 'other', [{ title: 'Elsewhere', url: '/loops.pdf' }])
    await store(db, 'intro_python', '/loops.pdf', [
      passage('far', embedding(0, 1), null), passage('near', embedding(5, 0), 3), passage('middle', embedding(1, 1)),
    ])
    await store(db, 'intro_python', '/draft.pdf', [passage('draft', embedding(1, 0))])
    await store(db, 'other', '/loops.pdf', [passage('foreign', embedding(1, 0))])

    const rows = await match(db, 'intro_python')
    expect(rows.map(row => row.id)).toEqual(['near', 'middle', 'far'])
    expect(rows[0]).toMatchObject({ url: '/loops.pdf', title: 'Loops', page: 3 })
    expect(rows[0]!.score).toBeCloseTo(1)
    expect(rows[1]!.score).toBeCloseTo(Math.SQRT1_2)
    expect(rows[2]!.page).toBeNull()
    expect((await match(db, 'intro_python', 1)).map(row => row.id)).toEqual(['near'])

    // A rename shows on the next search; a file no longer published is no longer found.
    await publish(db, 'intro_python', [{ title: 'Loops, renamed', url: '/loops.pdf' }])
    expect((await match(db, 'intro_python'))[0]!.title).toBe('Loops, renamed')
    await publish(db, 'intro_python', [])
    expect(await match(db, 'intro_python')).toEqual([])
  }
  finally {
    await db.close()
  }
})

it('replaces a file\'s passages, and removing the file removes them', async () => {
  const db = await migrated()
  try {
    await publish(db, 'intro_python', [{ title: 'Loops', url: '/loops.pdf' }])
    await store(db, 'intro_python', '/loops.pdf', [passage('a', embedding(1, 0)), passage('b', embedding(0, 1))])
    await store(db, 'intro_python', '/loops.pdf', [passage('c', embedding(1, 0))])
    expect((await match(db, 'intro_python')).map(row => row.id)).toEqual(['c'])
    const file = await db.query('select status, passage_count, error from public.extra_material_files')
    expect(file.rows).toEqual([{ status: 'ready', passage_count: 1, error: null }])

    await db.exec(`delete from public.extra_material_files where url = '/loops.pdf'`)
    expect((await db.query('select id from public.extra_material_passages')).rows).toEqual([])
  }
  finally {
    await db.close()
  }
})

it('lets only the server read or write the index', async () => {
  const db = await migrated()
  try {
    for (const role of ['anon', 'authenticated']) {
      await db.exec(`set role ${role}`)
      await expect(db.query('select * from public.extra_material_files')).rejects.toThrow('permission denied')
      await expect(db.query('select * from public.extra_material_passages')).rejects.toThrow('permission denied')
      await expect(match(db, 'intro_python')).rejects.toThrow('permission denied')
      await expect(store(db, 'intro_python', '/loops.pdf', [])).rejects.toThrow('permission denied')
      await db.exec('reset role')
    }
    await publish(db, 'intro_python', [{ title: 'Loops', url: '/loops.pdf' }])
    await db.exec('set role service_role')
    await store(db, 'intro_python', '/loops.pdf', [passage('a', embedding(1, 0))])
    expect((await match(db, 'intro_python')).map(row => row.id)).toEqual(['a'])
    // Indexing on publish records a file that could not be indexed.
    await db.exec(`insert into public.extra_material_files (course_id, url, title, status, passage_count, error)
      values ('intro_python', '/scan.pdf', 'Scan', 'failed', 0, 'No text.')`)
  }
  finally {
    await db.close()
  }
})
