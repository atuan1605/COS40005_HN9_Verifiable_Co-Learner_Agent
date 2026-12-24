import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { emptyDatabase } from '../support/database'

it('keeps one request and atomically links checked observations to its owned student message', async () => {
  const db = emptyDatabase()
  const owner = '00000000-0000-4000-8000-000000000001'
  const other = '00000000-0000-4000-8000-000000000002'
  const conversationId = '00000000-0000-4000-8000-000000000003'
  const requestId = '00000000-0000-4000-8000-000000000004'
  const teacherMessageId = '00000000-0000-4000-8000-000000000005'
  const time = '2026-11-30T00:00:00.123456Z'
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema private;
      create table public.students (id uuid primary key);
      create table public.courses (id text primary key);
      create table public.conversations (id uuid primary key, student_id uuid, course_id text, module_id text);
      create table public.messages (
        id uuid primary key default gen_random_uuid(), conversation_id uuid references public.conversations (id),
        author text, exercise_id text, text text, created_at timestamptz
      );
      create table public.submissions (id uuid primary key, student_id uuid, course_id text, module_id text, exercise_id text, outcome text);
      create table public.activity_log (student_id uuid, course_id text, event_type text, payload jsonb);
      insert into public.students values ('${owner}'), ('${other}');
      insert into public.courses values ('python'), ('other_course');
      insert into public.conversations values ('${conversationId}', '${owner}', 'python', 'loops');
      insert into public.messages values ('${teacherMessageId}', '${conversationId}', 'teacher', 'sum', 'Try a small list.', '${time}');
      grant select on public.conversations to service_role;
      grant select, insert on public.messages to service_role;
    `)
    for (const filename of [
      '20261201091210_store_co_learner_analysis.sql',
      '20261201093833_allow_run_and_quiz_mistake_analysis.sql',
      '20261201100636_allow_checked_chat_analysis.sql',
    ]) {
      await db.exec(await readFile(new URL(`../../../supabase/migrations/${filename}`, import.meta.url), 'utf8'))
    }
    await db.exec('set role service_role')
    const append = () => db.query<{ id: string }>(`
      insert into public.messages (conversation_id, client_message_id, author, exercise_id, text, created_at)
      values ($1, $2, 'student', 'sum', 'My answer is two.', '2026-11-30T00:00:00.123456Z')
      on conflict (conversation_id, client_message_id) do nothing returning id
    `, [conversationId, requestId])
    const message = (await append()).rows[0]!
    expect((await append()).rows).toEqual([])

    const insert = (studentId: string, courseId: string, messageId: string, evidenceAt = time) => db.query(`
      insert into public.co_learner_runs (turn_id, student_id, course_id, module_id, exercise_id, source, evidence_ref,
        evidence_at, started_at, model_ms, verification_ms, outcome, verdict, checked_analysis)
      values (gen_random_uuid(), $1, $2, 'loops', 'sum', 'student_message', $3, $4, now(), 200, 1, 'ok', 'allow', $5::jsonb)
    `, [studentId, courseId, messageId, evidenceAt, JSON.stringify({
      mistakes: [{ evidenceRef: messageId, errorKind: 'concept', observation: 'The value omits one item.', confidence: 'medium' }],
    })])
    await expect(insert(other, 'python', message.id)).rejects.toMatchObject({ code: '23514' })
    await expect(insert(owner, 'other_course', message.id)).rejects.toMatchObject({ code: '23514' })
    await expect(insert(owner, 'python', teacherMessageId)).rejects.toMatchObject({ code: '23514' })
    await expect(insert(owner, 'python', message.id, '2026-11-30T00:00:00.123Z')).rejects.toMatchObject({ code: '23514' })
    expect((await db.query('select * from public.mistake_records')).rows).toEqual([])
    await insert(owner, 'python', message.id)
    await expect(insert(owner, 'python', message.id)).rejects.toMatchObject({ code: '23505' })
    expect((await db.query('select evidence_ref, observation from public.mistake_records')).rows).toEqual([
      { evidence_ref: message.id, observation: 'The value omits one item.' },
    ])
    await db.exec('set role authenticated')
    await expect(db.query('select checked_analysis from public.co_learner_runs')).rejects.toMatchObject({ code: '42501' })
  }
  finally {
    await db.close()
  }
})
