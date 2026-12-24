import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

it('keeps legacy rows and deduplicates new attempt keys in the database', async () => {
  const db = emptyDatabase()
  try {
    await db.exec(`
      create table public.evidence (student_id uuid, course_id text, module_id text, exercise_id text);
      create table public.submissions (student_id uuid, course_id text, module_id text, exercise_id text);
      create table public.activity_log (student_id uuid, course_id text, event_type text, payload jsonb);
      insert into public.evidence values ('00000000-0000-4000-8000-000000000001', 'python', 'loops', 'sum');
      insert into public.activity_log values ('00000000-0000-4000-8000-000000000001', 'python', 'run_finished', '{}');
    `)
    await db.exec(await readFile(new URL('../../../supabase/migrations/20261201053132_deduplicate_submission_evidence.sql', import.meta.url), 'utf8'))

    const attempt = '00000000-0000-4000-8000-000000000002'
    const evidence = (studentId: string, exerciseId: string) => db.query(
      `insert into public.evidence values ($1, 'python', 'loops', $2, $3)`, [studentId, exerciseId, attempt],
    )
    const run = () => db.query(
      `insert into public.activity_log values ('00000000-0000-4000-8000-000000000001', 'python', 'run_finished', $1::jsonb)`,
      [JSON.stringify({ eventId: attempt })],
    )
    const student = '00000000-0000-4000-8000-000000000001'
    await evidence(student, 'sum')
    await expect(evidence(student, 'sum')).rejects.toMatchObject({ code: '23505' })
    await evidence(student, 'count')
    await evidence('00000000-0000-4000-8000-000000000003', 'sum')
    await run()
    await expect(run()).rejects.toMatchObject({ code: '23505' })
    const submission = () => db.query(
      `insert into public.submissions values ('00000000-0000-4000-8000-000000000001', 'python', 'loops', 'sum', $1)`, [attempt],
    )
    await submission()
    await expect(submission()).rejects.toMatchObject({ code: '23505' })
    expect((await db.query('select * from public.evidence')).rows).toHaveLength(4)
    expect((await db.query('select * from public.activity_log')).rows).toHaveLength(2)
  }
  finally {
    await db.close()
  }
})
