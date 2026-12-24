import { readFile, readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)
const migration = '20261203200000_decision_search_failed.sql'
const student = 'a11a11a1-1111-4111-8111-111111111111'

it('records a failed search as its own outcome, with no ruling, and keeps the chain verified', async () => {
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
    for (const name of (await readdir(migrations)).sort().filter(name => name.endsWith('.sql') && name < migration)) {
      await db.exec(await readFile(new URL(name, migrations), 'utf8'))
    }
    await db.exec(`insert into auth.users (id, email) values ('${student}', 'an@example.com')`)
    const insert = (outcome: string, verdict: string | null, ruleId: string | null, reasonCode: string | null) => db.exec(`
      insert into public.decisions
        (recorded_at, student_id, course_id, turn_id, agent, proposed_move, outcome, verdict, ruled_move,
         rule_id, reason_code, masteries, unlocked_module_ids, verify_shield_on, retrieval)
      values (clock_timestamp(), '${student}', 'intro_python', gen_random_uuid(), 'teacher', 'retrieve_passages', '${outcome}',
        ${verdict ? `'${verdict}'` : 'null'}, null, ${ruleId ? `'${ruleId}'` : 'null'}, ${reasonCode ? `'${reasonCode}'` : 'null'},
        '[]', '[]', true, '{"classification":"needs_reading","rounds":[],"handed":[],"suggestion":null}');
    `)
    await db.exec('set role service_role')
    await insert('ruled', 'allow', 'reading_suggestion_retrieved', 'NO_SUGGESTION')
    await db.exec('reset role')

    const sql = await readFile(new URL(migration, migrations), 'utf8')
    await db.exec(sql)
    await db.exec(sql)
    await db.exec('set role service_role')

    await insert('search_failed', null, null, 'SEARCH_FAILED')
    await insert('step_cap', null, null, null)
    await expect(insert('search_failed', 'allow', null, 'SEARCH_FAILED')).rejects.toThrow()
    await expect(insert('search_failed', null, 'reading_suggestion_retrieved', 'SEARCH_FAILED')).rejects.toThrow()
    await expect(insert('search_failed', null, null, 'NO_SUGGESTION')).rejects.toThrow()
    await expect(insert('search_failed', null, null, null)).rejects.toThrow()

    expect((await db.query('select outcome, verdict, rule_id, reason_code from public.decisions order by id')).rows).toEqual([
      { outcome: 'ruled', verdict: 'allow', rule_id: 'reading_suggestion_retrieved', reason_code: 'NO_SUGGESTION' },
      { outcome: 'search_failed', verdict: null, rule_id: null, reason_code: 'SEARCH_FAILED' },
      { outcome: 'step_cap', verdict: null, rule_id: null, reason_code: null },
    ])
    const chain = await db.query<{ verify_decision_chain: string | null }>('select public.verify_decision_chain()')
    expect(chain.rows[0]?.verify_decision_chain).toBeNull()
  }
  finally {
    await db.close()
  }
})
