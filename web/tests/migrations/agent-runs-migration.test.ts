import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = [
  '20261201091210_store_co_learner_analysis.sql',
  '20261201093833_allow_run_and_quiz_mistake_analysis.sql',
  '20261201100636_allow_checked_chat_analysis.sql',
  '20261201150000_co_learner_run_totals.sql',
  '20261202110000_agent_runs_and_co_learner_decisions.sql',
].map(name => new URL(`../../../supabase/migrations/${name}`, import.meta.url))

const student = '00000000-0000-4000-8000-000000000001'

async function database() {
  const db = emptyDatabase()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema private;
    create table public.students (id uuid primary key);
    create table public.courses (id text primary key);
    create table public.submissions (id uuid primary key, student_id uuid, course_id text, module_id text, exercise_id text, outcome text);
    create table public.activity_log (student_id uuid, course_id text, event_type text, payload jsonb);
    create table public.conversations (id uuid primary key, student_id uuid, course_id text, module_id text);
    create table public.messages (id uuid primary key, conversation_id uuid, exercise_id text, author text, created_at timestamptz);
    create table public.decisions (
      id bigint generated always as identity primary key,
      agent text not null,
      verdict text,
      constraint decisions_agent check (agent in ('teacher', 'deskmate')),
      constraint decisions_verdict check (verdict in ('allow', 'block', 'downgrade'))
    );
    insert into public.students values ('${student}');
    insert into public.courses values ('python');
  `)
  for (const migration of migrations) await db.exec(await readFile(migration, 'utf8'))
  return db
}

it('lets a Co-learner decision be trimmed, and only a Co-learner decision', async () => {
  const db = await database()
  try {
    await db.exec(`insert into public.decisions (agent, verdict) values ('co_learner', 'trim'), ('co_learner', 'block'), ('teacher', 'downgrade')`)
    await expect(db.exec(`insert into public.decisions (agent, verdict) values ('teacher', 'trim')`)).rejects.toThrow()
    await expect(db.exec(`insert into public.decisions (agent, verdict) values ('somebody', 'allow')`)).rejects.toThrow()
  }
  finally {
    await db.close()
  }
})

it('keeps the Co-learner raw output, capped in length', async () => {
  const db = await database()
  try {
    await db.exec(`alter table public.co_learner_runs disable trigger store_checked_mistakes;`)
    const insert = (id: string, raw: string) => db.query(`insert into public.co_learner_runs (turn_id, student_id, course_id, module_id, exercise_id, source, evidence_ref,
      started_at, model_ms, verification_ms, outcome, verdict, raw_output) values ($1::uuid, '${student}', 'python', 'loops', 'sum', 'submission', $1::text,
      now(), 1, 1, 'blocked', 'block', $2)`, [id, raw])
    await insert('00000000-0000-4000-8000-0000000000b1', '{"mistakes":[]}')
    await expect(insert('00000000-0000-4000-8000-0000000000b2', 'x'.repeat(20_001))).rejects.toThrow()
  }
  finally {
    await db.close()
  }
})

it('stores Teacher runs and totals them for the server only', async () => {
  const db = await database()
  try {
    await db.exec(`
      insert into public.teacher_runs (turn_id, student_id, course_id, module_id, phase, started_at, model_ms, input_tokens, output_tokens, outcome, verdict) values
        ('00000000-0000-4000-8000-0000000000c1', '${student}', 'python', 'loops', 'turn', '2026-10-01', 900, 800, 100, 'ok', 'allow'),
        ('00000000-0000-4000-8000-0000000000c2', '${student}', 'python', 'loops', 'turn', '2026-11-20', 5000, null, null, 'failed', null),
        ('00000000-0000-4000-8000-0000000000c3', '${student}', 'python', 'loops', 'plan', '2026-11-21', 700, 300, null, 'step_cap', null);
    `)
    await expect(db.exec(`insert into public.teacher_runs (turn_id, student_id, course_id, module_id, phase, started_at, model_ms, outcome)
      values ('00000000-0000-4000-8000-0000000000c4', '${student}', 'python', 'loops', 'turn', now(), 1, 'exploded')`)).rejects.toThrow()

    await db.exec('set role service_role')
    const totals = async (since: string | null) => (await db.query('select * from public.teacher_run_totals($1)', [since])).rows[0]
    expect(await totals(null)).toEqual({ runs: 3, failed: 1, step_cap: 1, input_tokens: 1100, output_tokens: 100 })
    expect(await totals('2026-11-01T00:00:00Z')).toEqual({ runs: 2, failed: 1, step_cap: 1, input_tokens: 300, output_tokens: 0 })

    await db.exec('reset role; set role authenticated')
    await expect(totals(null)).rejects.toMatchObject({ code: '42501' })
    await expect(db.exec('select * from public.teacher_runs')).rejects.toMatchObject({ code: '42501' })
  }
  finally {
    await db.close()
  }
})
