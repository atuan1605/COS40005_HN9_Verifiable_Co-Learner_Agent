import { readFile, readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)
const migration = '20261202090000_remove_deskmate.sql'

it('removes the deskmate switch and the message addressee, and leaves the decision chain intact', async () => {
  const db = emptyDatabase()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create role supabase_auth_admin;
      create schema auth;
      create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, created_at timestamptz not null default now());
    `)
    for (const name of (await readdir(migrations)).sort().filter(name => name.endsWith('.sql') && name < migration)) {
      await db.exec(await readFile(new URL(name, migrations), 'utf8'))
    }
    await db.exec(`
      insert into auth.users (id) values ('00000000-0000-4000-8000-000000000001');
      insert into public.conversations (student_id, course_id, module_id)
        select id, 'intro_python', 'loops' from public.students;
      insert into public.messages (conversation_id, author, text, exercise_id, addressed_agent)
        select id, 'student', 'Hello', 'sum_of_a_list', 'teacher' from public.conversations;
      insert into public.decisions
        (recorded_at, student_id, course_id, turn_id, agent, proposed_move, verdict, ruled_move,
         rule_id, reason_code, masteries, unlocked_module_ids, verify_shield_on, addressed_agent)
      select now(), id, 'intro_python', gen_random_uuid(), 'deskmate', 'peer_question', 'allow', 'peer_question',
             'role_table', 'ROLE_PERMITTED', '[]', '[]', true, 'deskmate'
      from public.students;
    `)
    expect((await db.query('select public.verify_decision_chain() as broken')).rows).toEqual([{ broken: null }])

    const sql = await readFile(new URL(migration, migrations), 'utf8')
    await db.exec(sql)

    expect((await db.query(`select to_regclass('public.deskmate_settings') as found`)).rows).toEqual([{ found: null }])
    expect((await db.query(`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'messages' and column_name = 'addressed_agent'
    `)).rows).toEqual([])
    expect((await db.query('select text from public.messages')).rows).toEqual([{ text: 'Hello' }])
    await expect(db.exec(`
      insert into public.messages (conversation_id, author, approved_move, text, exercise_id)
        select id, 'deskmate', 'peer_question', 'Hi', 'sum_of_a_list' from public.conversations
    `)).rejects.toThrow()
    await db.exec(`
      insert into public.messages (conversation_id, author, approved_move, text, exercise_id)
        select id, 'teacher', null, 'Try again', 'sum_of_a_list' from public.conversations
    `)

    expect((await db.query('select agent, addressed_agent from public.decisions')).rows).toEqual([
      { agent: 'deskmate', addressed_agent: 'deskmate' },
    ])
    expect((await db.query('select public.verify_decision_chain() as broken')).rows).toEqual([{ broken: null }])
  }
  finally {
    await db.close()
  }
})
