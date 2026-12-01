import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'

it('stores an owned checked analysis and its records atomically with server-only access', async () => {
  const db = new PGlite()
  const owner = '00000000-0000-4000-8000-000000000001'
  const other = '00000000-0000-4000-8000-000000000002'
  const evidence = '00000000-0000-4000-8000-000000000003'
  const turnId = '00000000-0000-4000-8000-000000000004'
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema private;
      create table public.students (id uuid primary key);
      create table public.courses (id text primary key);
      create table public.submissions (id uuid primary key, student_id uuid, course_id text, module_id text, exercise_id text, outcome text);
      insert into public.students values ('${owner}'), ('${other}');
      insert into public.courses values ('python');
      insert into public.submissions values ('${evidence}', '${owner}', 'python', 'loops', 'sum', 'failed');
      grant select on public.submissions to service_role;
    `)
    await db.exec(await readFile(new URL('../../supabase/migrations/20261201091210_store_co_learner_analysis.sql', import.meta.url), 'utf8'))
    const insert = (studentId: string, evidenceRef: string) => db.query(`
      insert into public.co_learner_runs (turn_id, student_id, course_id, module_id, exercise_id, source,
        evidence_ref, started_at, model_ms, verification_ms, outcome, verdict, checked_analysis)
      values ($1, $2, 'python', 'loops', 'sum', 'submission', $3, now(), 350, 1, 'ok', 'trim', $4::jsonb)
    `, [turnId, studentId, evidence, JSON.stringify({ mistakes: [{ evidenceRef, errorKind: 'logic', observation: 'The total omits an item.', confidence: 'medium' }], pattern: null, suggestedFocus: 'none' })])

    await db.exec('set role service_role')
    await expect(insert(other, evidence)).rejects.toMatchObject({ code: '23514' })
    await expect(insert(owner, other)).rejects.toMatchObject({ code: '23514' })
    expect((await db.query('select turn_id from public.co_learner_runs')).rows).toEqual([])
    await insert(owner, evidence)
    await expect(insert(owner, evidence)).rejects.toMatchObject({ code: '23505' })
    expect((await db.query('select turn_id, evidence_ref, observation from public.mistake_records')).rows)
      .toEqual([{ turn_id: turnId, evidence_ref: evidence, observation: 'The total omits an item.' }])
    await expect(db.query('delete from public.co_learner_runs')).rejects.toMatchObject({ code: '42501' })
    await db.exec('set role authenticated')
    await expect(db.query('select turn_id from public.co_learner_runs')).rejects.toMatchObject({ code: '42501' })
    await expect(db.query('select id from public.mistake_records')).rejects.toMatchObject({ code: '42501' })
  }
  finally {
    await db.close()
  }
})
