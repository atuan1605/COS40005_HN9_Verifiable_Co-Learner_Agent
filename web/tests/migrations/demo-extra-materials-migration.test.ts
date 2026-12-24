import { existsSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import type { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)
const migration = '20261225110000_course_demo_extra_materials.sql'

async function migrationsBefore(): Promise<PGlite> {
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
  const files = (await readdir(migrations)).sort().filter(name => name.endsWith('.sql') && name < migration)
  for (const name of files) await db.exec(await readFile(new URL(name, migrations), 'utf8'))
  return db
}

type Spec = { extraMaterials: { title: string, url: string }[] }

async function stored(db: PGlite): Promise<{ spec: Spec, draft: Spec | null }> {
  const result = await db.query<{ spec: Spec, draft: Spec | null }>(`select spec, draft from public.courses where id = 'intro_python'`)
  return result.rows[0]!
}

const bundled: Spec = JSON.parse(await readFile(new URL('../../course-specs/intro-python.json', import.meta.url), 'utf8'))
const apply = async (db: PGlite) => db.exec(await readFile(new URL(migration, migrations), 'utf8'))

it('lists the same four Extra Materials as the bundled course spec, each with its file', async () => {
  const db = await migrationsBefore()
  try {
    await apply(db)
    const { spec, draft } = await stored(db)
    expect(spec.extraMaterials).toEqual(bundled.extraMaterials)
    expect(spec.extraMaterials).toHaveLength(4)
    expect(draft).toBeNull()
    for (const { url } of spec.extraMaterials) {
      expect(existsSync(new URL(`../../public${url}`, import.meta.url)), url).toBe(true)
    }
  }
  finally {
    await db.close()
  }
})

it('appends to what a lecturer has listed, in spec and draft, and only once', async () => {
  const db = await migrationsBefore()
  try {
    const own = { title: 'Lecture notes', url: '/extra-materials/notes.pdf' }
    // The lecturer added a file to the published spec, and the draft already has one of the new ones.
    const renamed = { title: 'Loops', url: '/extra-materials/python-loops-guide.pdf' }
    await db.query(`update public.courses
      set spec = jsonb_set(spec, '{extraMaterials}', $1::jsonb),
          draft = jsonb_set(spec, '{extraMaterials}', $2::jsonb)
      where id = 'intro_python'`, [JSON.stringify([own]), JSON.stringify([renamed, own])])

    await apply(db)
    await apply(db)

    const [loops, mistakes] = bundled.extraMaterials.slice(2)
    const { spec, draft } = await stored(db)
    expect(spec.extraMaterials).toEqual([own, loops, mistakes])
    expect(draft!.extraMaterials).toEqual([renamed, own, mistakes])
  }
  finally {
    await db.close()
  }
})
