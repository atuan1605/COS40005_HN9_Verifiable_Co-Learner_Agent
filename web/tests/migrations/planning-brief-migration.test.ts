import { readFile, readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)
const migration = '20261202120000_planning_brief_and_plan_reasons.sql'

it('stores a brief beside a decision and a reason on a plan step, and reads rows from before both', async () => {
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
    const student = (await db.query<{ id: string }>('select id from public.students limit 1')).rows[0]!.id
    const turn = '22222222-2222-4222-8222-222222222222'

    await db.exec(`
      insert into public.learning_plans (student_id, course_id, module_id, revision, steps, trigger, decision_turn_id)
      values ('${student}', 'intro_python', 'loops', 1, '[{"kind":"exercise","ref":"say_hello"}]', 'module_opened', '${turn}');
    `)
    await db.exec(`
      insert into public.learning_plans (student_id, course_id, module_id, revision, steps, trigger, decision_turn_id)
      values ('${student}', 'intro_python', 'loops', 2,
              '[{"kind":"exercise","ref":"say_hello","reason":{"findingId":"mistake:loops:exercise:say_hello","text":"Say hello was missed twice."}}]',
              'failed_submissions', '${turn}');
    `)

    expect((await db.query('select revision, steps from public.learning_plans order by revision')).rows).toEqual([
      { revision: 1, steps: [{ kind: 'exercise', ref: 'say_hello' }] },
      {
        revision: 2,
        steps: [{
          kind: 'exercise',
          ref: 'say_hello',
          reason: { findingId: 'mistake:loops:exercise:say_hello', text: 'Say hello was missed twice.' },
        }],
      },
    ])

    await expect(db.exec(`
      insert into public.learning_plans (student_id, course_id, module_id, revision, steps, trigger, decision_turn_id)
      values ('${student}', 'intro_python', 'loops', 3, '[{"kind":"exercise","ref":"say_hello","reason":"because"}]', 'failed_submissions', '${turn}');
    `)).rejects.toThrow()
    await expect(db.exec(`
      insert into public.learning_plans (student_id, course_id, module_id, revision, steps, trigger, decision_turn_id)
      values ('${student}', 'intro_python', 'loops', 3, '[{"kind":"exercise","ref":"say_hello","reason":{"text":"no finding"}}]', 'failed_submissions', '${turn}');
    `)).rejects.toThrow()

    await db.exec(`
      insert into public.decisions
        (recorded_at, student_id, course_id, turn_id, agent, proposed_move, verdict, ruled_move,
         rule_id, reason_code, masteries, unlocked_module_ids, verify_shield_on, brief)
      select now(), id, 'intro_python', gen_random_uuid(), 'co_learner', 'planning_brief', 'allow', 'planning_brief',
             'planning_brief_records', 'BRIEF_FROM_RECORDS', '[]', '[]', true,
             '{"findings":[{"id":"mistake:loops:exercise:say_hello","record":"exercise:say_hello","moduleId":"loops","text":"Say hello was missed twice."}],"records":["exercise:say_hello"]}'
      from public.students;
      insert into public.decisions
        (recorded_at, student_id, course_id, turn_id, agent, proposed_move, verdict, ruled_move,
         rule_id, reason_code, masteries, unlocked_module_ids, verify_shield_on)
      select now() + interval '1 second', id, 'intro_python', gen_random_uuid(), 'teacher', 'answer_question', 'allow', 'answer_question',
             'role_table', 'ROLE_PERMITTED', '[]', '[]', true
      from public.students;
    `)
    expect((await db.query('select proposed_move, brief from public.decisions order by recorded_at')).rows).toEqual([
      {
        proposed_move: 'planning_brief',
        brief: {
          findings: [{ id: 'mistake:loops:exercise:say_hello', record: 'exercise:say_hello', moduleId: 'loops', text: 'Say hello was missed twice.' }],
          records: ['exercise:say_hello'],
        },
      },
      { proposed_move: 'answer_question', brief: null },
    ])
    await expect(db.exec(`
      insert into public.decisions
        (recorded_at, student_id, course_id, turn_id, agent, proposed_move, verdict, ruled_move,
         rule_id, reason_code, masteries, unlocked_module_ids, verify_shield_on, brief)
      select now() + interval '2 seconds', id, 'intro_python', gen_random_uuid(), 'co_learner', 'planning_brief', 'allow', 'planning_brief',
             'planning_brief_records', 'BRIEF_FROM_RECORDS', '[]', '[]', true, '{"findings":{}}'
      from public.students;
    `)).rejects.toThrow()
  }
  finally {
    await db.close()
  }
})
