import { readFile, readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)
const migration = '20261225090000_delete_deskmate_decisions.sql'

async function database(agents: string[]) {
  const db = emptyDatabase()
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
  await db.exec(`insert into auth.users (id) values ('00000000-0000-4000-8000-000000000001')`)
  const insert = (agent: string) => db.query(`
    insert into public.decisions
      (recorded_at, student_id, course_id, turn_id, agent, proposed_move, outcome, verdict, ruled_move,
       rule_id, reason_code, masteries, unlocked_module_ids, verify_shield_on)
    select now(), id, 'intro_python', gen_random_uuid(), $1::text, 'a_move', 'ruled', 'allow', 'a_move',
           'role_table', 'ROLE_PERMITTED', '[]', '[]', true
    from public.students`, [agent])
  for (const agent of agents) await insert(agent)
  const rows = async () => (await db.query<{ id: number, agent: string, content_hash: string }>(
    'select id, agent, content_hash from public.decisions order by id')).rows
  const broken = async () => (await db.query<{ broken: number | null }>(
    'select public.verify_decision_chain() as broken')).rows[0]!.broken
  const apply = async () => db.exec(await readFile(new URL(migration, migrations), 'utf8'))
  return { db, insert, rows, broken, apply }
}

it('deletes only the deskmate decisions, and the chain verifies before and after a new decision', async () => {
  const { db, insert, rows, broken, apply } = await database(
    ['deskmate', 'teacher', 'deskmate', 'deskmate', 'co_learner', 'teacher', 'deskmate'])
  try {
    const kept = (await rows()).filter(row => row.agent !== 'deskmate')
    expect(await broken()).toBeNull()

    await apply()

    expect(await rows()).toEqual(kept)
    expect(await broken()).toBeNull()
    await insert('teacher')
    expect(await broken()).toBeNull()
    await expect(insert('deskmate')).rejects.toThrow()
  }
  finally {
    await db.close()
  }
})

it('deletes nothing when the chain is already broken', async () => {
  const { db, rows, apply } = await database(['teacher', 'deskmate', 'teacher'])
  try {
    await db.exec(`update public.decisions set proposed_move = 'edited' where id = (select min(id) from public.decisions)`)
    const before = await rows()

    await expect(apply()).rejects.toThrow('already broken')

    expect(await rows()).toEqual(before)
  }
  finally {
    await db.close()
  }
})
