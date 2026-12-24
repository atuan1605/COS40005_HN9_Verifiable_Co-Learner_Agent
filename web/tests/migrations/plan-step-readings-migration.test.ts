import { readFile, readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)
const migration = '20261203120000_plan_step_readings.sql'

it('stores a reading on a plan step, still reads steps without one, and refuses a reading with no passage', async () => {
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
    await db.exec(`insert into auth.users (id) values ('00000000-0000-4000-8000-000000000004');`)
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

    await db.exec(`
      insert into public.learning_plans (student_id, course_id, module_id, revision, steps, trigger, decision_turn_id)
      values ('${student}', 'intro_python', 'loops', 3,
              '[{"kind":"materials","ref":"","reading":{"passageId":"byte-5-3","documentTitle":"A Byte of Python","section":"5.3","page":41}}]',
              'failed_submissions', '${turn}');
    `)
    expect((await db.query('select steps from public.learning_plans where revision = 3')).rows).toEqual([
      { steps: [{ kind: 'materials', ref: '', reading: { passageId: 'byte-5-3', documentTitle: 'A Byte of Python', section: '5.3', page: 41 } }] },
    ])

    await expect(db.exec(`
      insert into public.learning_plans (student_id, course_id, module_id, revision, steps, trigger, decision_turn_id)
      values ('${student}', 'intro_python', 'loops', 4, '[{"kind":"materials","ref":"","reading":{"section":"5.3"}}]', 'failed_submissions', '${turn}');
    `)).rejects.toThrow()
  }
  finally {
    await db.close()
  }
})
