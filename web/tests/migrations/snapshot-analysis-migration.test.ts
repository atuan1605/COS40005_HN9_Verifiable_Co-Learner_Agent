import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

const migrations = [
  '20261201091210_store_co_learner_analysis.sql',
  '20261201093833_allow_run_and_quiz_mistake_analysis.sql',
  '20261201100636_allow_checked_chat_analysis.sql',
  '20261203240000_editor_snapshot_event.sql',
  '20261203250000_snapshot_mistake_analysis.sql',
]

it('accepts a snapshot analysis only against its own editor snapshot event and keeps its records provisional', async () => {
  const db = emptyDatabase()
  const owner = '00000000-0000-4000-8000-000000000001'
  const other = '00000000-0000-4000-8000-000000000002'
  const eventId = '00000000-0000-4000-8000-000000000003'
  const runEventId = '00000000-0000-4000-8000-000000000004'
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema private;
      create table public.students (id uuid primary key);
      create table public.courses (id text primary key);
      create table public.submissions (id uuid primary key, student_id uuid, course_id text, module_id text, exercise_id text, outcome text);
      create table public.conversations (id uuid primary key, student_id uuid, course_id text, module_id text);
      create table public.messages (
        id uuid primary key default gen_random_uuid(), conversation_id uuid, author text, exercise_id text,
        text text, created_at timestamptz
      );
      alter table public.messages drop constraint if exists messages_conversation_client_message_key;
      create table public.activity_log (
        student_id uuid, course_id text, event_type text, payload jsonb,
        constraint activity_log_event_type check (event_type in ('run_finished', 'quiz_answered', 'editor_snapshot'))
      );
      insert into public.students values ('${owner}'), ('${other}');
      insert into public.courses values ('python'), ('other_course');
      insert into public.activity_log values
        ('${owner}', 'python', 'editor_snapshot', '{"eventId":"${eventId}","exerciseId":"say_hello","hash":"9b2f7c41"}'),
        ('${owner}', 'python', 'run_finished', '{"eventId":"${runEventId}","moduleId":"getting_started","exerciseId":"say_hello","outcome":"error"}');
      grant select, insert on public.messages to service_role;
      grant select on public.activity_log to service_role;
    `)
    for (const filename of migrations) {
      await db.exec(await readFile(new URL(`../../../supabase/migrations/${filename}`, import.meta.url), 'utf8'))
    }
    await db.exec('set role service_role')
    const insert = (fields: { studentId?: string, courseId?: string, exerciseId?: string, evidenceRef?: string, evidenceAt?: string | null, questionId?: string | null, moduleId?: string }) => {
      const { studentId = owner, courseId = 'python', exerciseId = 'say_hello', evidenceRef = eventId,
        evidenceAt = null, questionId = null, moduleId = 'getting_started' } = fields
      return db.query(`
        insert into public.co_learner_runs (turn_id, student_id, course_id, module_id, exercise_id, question_id, source,
          evidence_ref, evidence_at, started_at, model_ms, verification_ms, outcome, verdict, checked_analysis)
        values (gen_random_uuid(), $1, $2, $3, $4, $5, 'snapshot', $6, $7, now(), 200, 1, 'ok', 'allow', $8::jsonb)
      `, [studentId, courseId, moduleId, exerciseId, questionId, evidenceRef, evidenceAt, JSON.stringify({
        mistakes: [{ evidenceRef, errorKind: 'logic', observation: 'The greeting joins no name.', confidence: 'medium' }],
      })])
    }
    await expect(insert({ studentId: other })).rejects.toMatchObject({ code: '23514' })
    await expect(insert({ courseId: 'other_course' })).rejects.toMatchObject({ code: '23514' })
    await expect(insert({ exerciseId: 'join_words' })).rejects.toMatchObject({ code: '23514' })
    await expect(insert({ evidenceRef: runEventId })).rejects.toMatchObject({ code: '23514' })
    await expect(insert({ evidenceAt: new Date().toISOString() })).rejects.toMatchObject({ code: '23514' })
    await expect(insert({ questionId: 'q1', exerciseId: undefined })).rejects.toMatchObject({ code: '23514' })
    expect((await db.query('select * from public.mistake_records')).rows).toEqual([])

    await insert({})
    expect((await db.query('select source, exercise_id, question_id, evidence_ref, observation from public.mistake_records')).rows)
      .toEqual([{
        source: 'snapshot',
        exercise_id: 'say_hello',
        question_id: null,
        evidence_ref: eventId,
        observation: 'The greeting joins no name.',
      }])
    await expect(insert({})).rejects.toMatchObject({ code: '23505' })

    await db.exec('set role authenticated')
    await expect(db.query('select checked_analysis from public.co_learner_runs')).rejects.toMatchObject({ code: '42501' })
  }
  finally {
    await db.close()
  }
})
