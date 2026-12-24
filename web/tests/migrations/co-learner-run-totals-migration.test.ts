import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = [
  '20261201091210_store_co_learner_analysis.sql',
  '20261201093833_allow_run_and_quiz_mistake_analysis.sql',
  '20261201100636_allow_checked_chat_analysis.sql',
  '20261201150000_co_learner_run_totals.sql',
].map(name => new URL(`../../../supabase/migrations/${name}`, import.meta.url))

it('totals every run, or every run since a time, for the server only', async () => {
  const db = emptyDatabase()
  const student = '00000000-0000-4000-8000-000000000001'
  try {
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
      insert into public.students values ('${student}');
      insert into public.courses values ('python');
    `)
    for (const migration of migrations) await db.exec(await readFile(migration, 'utf8'))
    // The trigger checks evidence on insert; these rows stand for runs already stored.
    await db.exec(`
      alter table public.co_learner_runs disable trigger store_checked_mistakes;
      insert into public.co_learner_runs (turn_id, student_id, course_id, module_id, exercise_id, source, evidence_ref,
        started_at, model_ms, verification_ms, input_tokens, output_tokens, outcome, verdict, checked_analysis) values
        ('00000000-0000-4000-8000-0000000000a1', '${student}', 'python', 'loops', 'sum', 'submission', 'e1', '2026-10-01', 900, 1, 800, 100, 'ok', 'allow', '{"mistakes":[]}'),
        ('00000000-0000-4000-8000-0000000000a2', '${student}', 'python', 'loops', 'sum', 'submission', 'e2', '2026-11-20', 5000, 0, null, null, 'timeout', null, null),
        ('00000000-0000-4000-8000-0000000000a3', '${student}', 'python', 'loops', 'sum', 'submission', 'e3', '2026-11-21', 700, 1, 300, null, 'blocked', 'block', null);
    `)

    await db.exec('set role service_role')
    const totals = async (since: string | null) => (await db.query('select * from public.co_learner_run_totals($1)', [since])).rows[0]
    expect(await totals(null)).toEqual({ runs: 3, timeout: 1, blocked: 1, input_tokens: 1100, output_tokens: 100 })
    expect(await totals('2026-11-01T00:00:00Z')).toEqual({ runs: 2, timeout: 1, blocked: 1, input_tokens: 300, output_tokens: 0 })

    await db.exec('reset role; set role authenticated')
    await expect(totals(null)).rejects.toMatchObject({ code: '42501' })
  }
  finally {
    await db.close()
  }
})
