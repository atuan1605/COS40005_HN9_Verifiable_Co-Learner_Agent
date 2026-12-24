import { readFile, readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)
const migration = '20261203090000_co_learner_retrieval.sql'

it('stores a retrieval beside a decision, refuses one without its rounds, and adds the reading suggestion column', async () => {
  const db = emptyDatabase()
  try {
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
    for (const name of (await readdir(migrations)).sort().filter(name => name.endsWith('.sql') && name <= migration)) {
      await db.exec(await readFile(new URL(name, migrations), 'utf8'))
    }
    await db.exec(`insert into auth.users (id) values ('00000000-0000-4000-8000-000000000003');`)

    const insert = (retrieval: string, agent = 'co_learner') => db.exec(`
      insert into public.decisions
        (recorded_at, student_id, course_id, turn_id, agent, proposed_move, verdict, ruled_move,
         rule_id, reason_code, masteries, unlocked_module_ids, verify_shield_on, retrieval)
      select now(), id, 'intro_python', gen_random_uuid(), '${agent}', 'retrieve_passages', 'allow', 'retrieve_passages',
             'reading_suggestion_retrieved', 'PASSAGE_RETRIEVED', '[]', '[]', true, '${retrieval}'
      from public.students;
    `)
    await insert('{"classification":"needs_reading","rounds":[{"query":"print","passages":[{"id":"p:0","score":0.9}]}],"handed":["p:0"],"suggestion":null}')
    await insert('{"classification":"needs_reading","rounds":[{"query":"print","passages":[{"id":"p:1","score":0.9}]}],"handed":["p:1"],"suggestion":null}', 'teacher')
    const stored = await db.query<{ agent: string, retrieval: { handed: string[] } }>('select agent, retrieval from public.decisions order by id')
    expect(stored.rows.map(row => [row.agent, row.retrieval.handed])).toEqual([['co_learner', ['p:0']], ['teacher', ['p:1']]])
    await expect(insert('{"classification":"needs_reading"}')).rejects.toThrow()

    const columns = await db.query(`select 1 from information_schema.columns where table_name = 'messages' and column_name = 'reading_suggestion'`)
    expect(columns.rows).toHaveLength(1)
  }
  finally {
    await db.close()
  }
})
