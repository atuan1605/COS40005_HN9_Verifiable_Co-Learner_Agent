import { readFile, readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)
const migration = '20261202160502_supplementary_documents.sql'

it('stores one server-only ingest record per course and document', async () => {
  const db = emptyDatabase()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create role supabase_auth_admin;
      create schema auth;
      create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, created_at timestamptz not null default now());
      create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      create schema storage;
      create table storage.buckets (id text primary key, name text, public boolean);
      create table storage.objects (id serial primary key, bucket_id text, name text);
      create function storage.foldername(name text) returns text[] language sql stable
        as $$ select string_to_array(name, '/') $$;
    `)
    for (const name of (await readdir(migrations)).sort().filter(name => name.endsWith('.sql') && name <= migration)) {
      await db.exec(await readFile(new URL(name, migrations), 'utf8'))
    }
    const write = (status: string, passageCount: number) => db.query(`
      insert into public.supplementary_documents (course_id, document_id, title, status, passage_count)
      values ('intro_python', 'guide', 'Python Guide', $1, $2)
      on conflict (course_id, document_id) do update set
        status = excluded.status, passage_count = excluded.passage_count
    `, [status, passageCount])
    await db.exec('set role service_role')
    await write('ready', 3)
    await write('ready', 2)
    expect((await db.query('select title, status, passage_count from public.supplementary_documents')).rows)
      .toEqual([{ title: 'Python Guide', status: 'ready', passage_count: 2 }])
    await expect(write('failed', 1)).rejects.toThrow()
    await write('failed', 0)
    expect((await db.query('select status, passage_count from public.supplementary_documents')).rows)
      .toEqual([{ status: 'failed', passage_count: 0 }])
    for (const role of ['anon', 'authenticated']) {
      await db.exec('reset role')
      await db.exec('set role ' + role)
      await expect(db.query('select * from public.supplementary_documents')).rejects.toThrow(/permission denied/)
    }
  }
  finally {
    await db.close()
  }
})
