import { readFile, readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)
const migration = '20261203210000_plan_research_findings.sql'

it('stores research findings beside a plan decision outside the content hash, leaves them out when there are none, and refuses a malformed payload', async () => {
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
    await db.exec(`insert into auth.users (id) values ('00000000-0000-4000-8000-000000000004');`)
    const student = (await db.query<{ id: string }>('select id from public.students limit 1')).rows[0]!.id

    // A plan decision written before the column existed, read back after the migration.
    await db.exec(`
      insert into public.decisions
        (recorded_at, student_id, course_id, turn_id, agent, proposed_move, verdict, ruled_move,
         rule_id, reason_code, masteries, unlocked_module_ids, verify_shield_on)
      select now(), id, 'intro_python', gen_random_uuid(), 'teacher', 'propose_plan', 'allow', 'propose_plan',
             'role_table', 'ROLE_PERMITTED', '[]', '[]', true
      from public.students;
    `)
    await db.exec(await readFile(new URL(migration, migrations), 'utf8'))

    const finding = {
      id: 'passage:loops:passage:p1',
      record: 'passage:p1',
      moduleId: 'loops',
      text: 'A concept question in Loops was answered from §Lists of The Python Handbook, p. 14.',
      documentTitle: 'The Python Handbook',
      section: 'Lists',
      page: 14,
    }
    await db.exec(`
      insert into public.decisions
        (recorded_at, student_id, course_id, turn_id, agent, proposed_move, verdict, ruled_move,
         rule_id, reason_code, masteries, unlocked_module_ids, verify_shield_on, research)
      select now() + interval '1 second', id, 'intro_python', gen_random_uuid(), 'teacher', 'propose_plan', 'allow', 'propose_plan',
             'role_table', 'ROLE_PERMITTED', '[]', '[]', true, '${JSON.stringify({ findings: [finding] })}'
      from public.students;
      insert into public.decisions
        (recorded_at, student_id, course_id, turn_id, agent, proposed_move, verdict, ruled_move,
         rule_id, reason_code, masteries, unlocked_module_ids, verify_shield_on)
      select now() + interval '2 seconds', id, 'intro_python', gen_random_uuid(), 'teacher', 'propose_plan', 'allow', 'propose_plan',
             'role_table', 'ROLE_PERMITTED', '[]', '[]', true
      from public.students;
    `)
    expect((await db.query('select proposed_move, research from public.decisions order by recorded_at')).rows).toEqual([
      { proposed_move: 'propose_plan', research: null },
      { proposed_move: 'propose_plan', research: { findings: [finding] } },
      { proposed_move: 'propose_plan', research: null },
    ])

    const chain = await db.query<{ verify_decision_chain: string | null }>('select public.verify_decision_chain()')
    expect(chain.rows[0]?.verify_decision_chain).toBeNull()

    await expect(db.exec(`
      insert into public.decisions
        (recorded_at, student_id, course_id, turn_id, agent, proposed_move, verdict, ruled_move,
         rule_id, reason_code, masteries, unlocked_module_ids, verify_shield_on, research)
      select now() + interval '2 seconds', id, 'intro_python', gen_random_uuid(), 'teacher', 'propose_plan', 'allow', 'propose_plan',
             'role_table', 'ROLE_PERMITTED', '[]', '[]', true, '{"findings":"p1"}'
      from public.students;
    `)).rejects.toThrow()
    await expect(db.exec(`
      insert into public.decisions
        (recorded_at, student_id, course_id, turn_id, agent, proposed_move, verdict, ruled_move,
         rule_id, reason_code, masteries, unlocked_module_ids, verify_shield_on, research)
      select now() + interval '3 seconds', id, 'intro_python', gen_random_uuid(), 'teacher', 'propose_plan', 'allow', 'propose_plan',
             'role_table', 'ROLE_PERMITTED', '[]', '[]', true, '"research"'
      from public.students;
    `)).rejects.toThrow()
  }
  finally {
    await db.close()
  }
})
