import { readFile, readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

// Spec 09 (#543): pins which decision fields the content hash covers. The Planning brief, the
// Co-learner retrieval and the Teacher's research findings are stored on the decision but are not
// hashed, a known limitation reported in the Project B evaluation. Covering them, or dropping a
// covered field, must be a deliberate change that updates this list.
const covered = [
  'addressed_agent', 'agent', 'code_version', 'course_history_id', 'course_id', 'id', 'masteries',
  'mastery_threshold', 'outcome', 'proposed_move', 'proposed_scope', 'reason_code', 'recorded_at',
  'rule_checks', 'rule_id', 'ruled_move', 'ruled_scope', 'state_version', 'student_id', 'tool_trace',
  'turn_id', 'unlocked_module_ids', 'verdict', 'verify_shield_on',
]
const migrations = new URL('../../../supabase/migrations/', import.meta.url)
const student = '00000000-0000-4000-8000-000000000543'

// A value of the column's type that differs from anything the stored decision holds.
function sample(type: string): unknown {
  if (type === 'uuid') return '00000000-0000-4000-8000-0000000005a3'
  if (type === 'jsonb' || type === 'json') return { pinned: 543 }
  if (type === 'boolean') return false
  if (type.startsWith('timestamp')) return '2001-02-03T04:05:06.000007Z'
  if (['integer', 'bigint', 'smallint', 'numeric', 'double precision', 'real'].includes(type)) return 0.543
  if (type === 'ARRAY') return ['pinned']
  return 'pinned-543'
}

it('hashes exactly the pinned decision fields, leaving the brief, retrieval and research unhashed', async () => {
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
    for (const name of (await readdir(migrations)).sort().filter(name => name.endsWith('.sql'))) {
      await db.exec(await readFile(new URL(name, migrations), 'utf8'))
    }
    await db.exec(`insert into auth.users (id, email) values ('${student}', 's@example.com')`)
    const decision = (await db.query<{ id: string }>(`
      insert into public.decisions (recorded_at, student_id, course_id, turn_id, agent, proposed_move, outcome, verdict, ruled_move, rule_id, reason_code, masteries, unlocked_module_ids, verify_shield_on)
      values (now(), '${student}', 'intro_python', gen_random_uuid(), 'teacher', 'answer_question', 'ruled', 'allow', 'answer_question', 'role_table', 'ROLE_PERMITTED', '[]', '[]', true)
      returning id`)).rows[0]!.id
    const hash = async (patch: Record<string, unknown>) => (await db.query<{ hash: string }>(
      'select private.decision_content_hash(jsonb_populate_record(d, $1::jsonb)) as hash from public.decisions d where id = $2',
      [JSON.stringify(patch), decision],
    )).rows[0]!.hash
    const base = await hash({})
    const columns = (await db.query<{ column_name: string, data_type: string }>(
      `select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = 'decisions'`,
    )).rows

    const hashed: string[] = []
    for (const { column_name: column, data_type: type } of columns) {
      if (await hash({ [column]: null }) !== base || await hash({ [column]: sample(type) }) !== base) hashed.push(column)
    }

    expect(hashed.sort()).toEqual([...covered].sort())
    for (const unhashed of ['brief', 'retrieval', 'research']) {
      expect(columns.map(column => column.column_name)).toContain(unhashed)
      expect(hashed).not.toContain(unhashed)
    }
  }
  finally {
    await db.close()
  }
}, 60_000)
