import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const submissionMigration = new URL('../../../supabase/migrations/20261201091210_store_co_learner_analysis.sql', import.meta.url)
const activityMigration = new URL('../../../supabase/migrations/20261201093833_allow_run_and_quiz_mistake_analysis.sql', import.meta.url)

it('stores an owned checked analysis and its records atomically with server-only access', async () => {
  const db = emptyDatabase()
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
      create table public.activity_log (student_id uuid, course_id text, event_type text, payload jsonb);
      insert into public.students values ('${owner}'), ('${other}');
      insert into public.courses values ('python');
      insert into public.submissions values ('${evidence}', '${owner}', 'python', 'loops', 'sum', 'failed');
      grant select on public.submissions to service_role;
    `)
    await db.exec(await readFile(submissionMigration, 'utf8'))
    await db.exec(await readFile(activityMigration, 'utf8'))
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

it('accepts owned failed Run and wrong Quiz evidence for their exact targets', async () => {
  const db = emptyDatabase()
  const student = '00000000-0000-4000-8000-000000000001'
  const other = '00000000-0000-4000-8000-000000000002'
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
      insert into public.students values ('${student}'), ('${other}');
      insert into public.courses values ('python'), ('other_course');
      insert into public.activity_log values
        ('${student}', 'python', 'run_finished', '{"eventId":"run","moduleId":"loops","exerciseId":"sum","outcome":"error"}'),
        ('${student}', 'python', 'run_finished', '{"eventId":"pass","moduleId":"loops","exerciseId":"sum","outcome":"completed"}'),
        ('${student}', 'python', 'quiz_answered', '{"eventId":"quiz","moduleId":"loops","questionId":"repeat","correct":false,"choice":2}'),
        ('${student}', 'python', 'quiz_answered', '{"eventId":"correct","moduleId":"loops","questionId":"repeat","correct":true,"choice":1}');
      grant select on public.activity_log to service_role;
    `)
    await db.exec(await readFile(submissionMigration, 'utf8'))
    await db.exec(await readFile(activityMigration, 'utf8'))
    const insert = (source: 'run' | 'quiz_answer', evidenceRef: string, target: string, studentId = student, courseId = 'python') => db.query(`
      insert into public.co_learner_runs (turn_id, student_id, course_id, module_id, exercise_id, question_id, source,
        evidence_ref, started_at, model_ms, verification_ms, outcome, verdict, checked_analysis)
      values (gen_random_uuid(), $1, $2, 'loops', $3, $4, $5, $6, now(), 350, 1, 'ok', 'allow', $7::jsonb)
    `, [studentId, courseId, source === 'run' ? target : null, source === 'quiz_answer' ? target : null, source, evidenceRef,
      JSON.stringify({ mistakes: [{ evidenceRef, errorKind: 'concept', observation: 'Check the loop condition.', confidence: 'medium' }] })])

    await db.exec('set role service_role')
    await expect(insert('run', 'run', 'sum', other)).rejects.toMatchObject({ code: '23514' })
    await expect(insert('run', 'run', 'sum', student, 'other_course')).rejects.toMatchObject({ code: '23514' })
    await expect(insert('run', 'pass', 'sum')).rejects.toMatchObject({ code: '23514' })
    await expect(insert('quiz_answer', 'correct', 'repeat')).rejects.toMatchObject({ code: '23514' })
    await expect(insert('quiz_answer', 'quiz', 'other_question')).rejects.toMatchObject({ code: '23514' })
    expect((await db.query('select * from public.co_learner_runs')).rows).toEqual([])

    await insert('run', 'run', 'sum')
    await insert('quiz_answer', 'quiz', 'repeat')
    expect((await db.query('select source, exercise_id, question_id, evidence_ref from public.mistake_records order by source')).rows).toEqual([
      { source: 'quiz_answer', exercise_id: null, question_id: 'repeat', evidence_ref: 'quiz' },
      { source: 'run', exercise_id: 'sum', question_id: null, evidence_ref: 'run' },
    ])
  }
  finally {
    await db.close()
  }
})
