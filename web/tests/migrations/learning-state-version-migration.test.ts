import { readFile, readdir } from 'node:fs/promises'
import { afterEach, expect, it, vi } from 'vitest'
import { learningContext } from '../../server/co-learner'
import { pythonCourse } from '../../server/course'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createSupabaseDecisionLogStore } from '../../server/storage/supabase-decision-log'
import { createSupabaseLearningStateSourceStore } from '../../server/storage/supabase-learning-state-source-store'
import { handleTurn } from '../support/memory-turn'
import { createFakeAgents } from '../support/fake-agents'
import { emptyDatabase } from '../support/database'

const migrations = new URL('../../../supabase/migrations/', import.meta.url)
const migration = '20261203190000_learning_state_version.sql'
const student = '00000000-0000-4000-8000-000000000003'
const otherStudent = '00000000-0000-4000-8000-000000000004'
const run = '00000000-0000-4000-8000-000000000005'
const submission = '00000000-0000-4000-8000-000000000006'
const scope = { studentId: student, courseId: pythonCourse.id, moduleId: 'getting_started', exercise: pythonCourse.studyModules[0]!.exercises[0]! }

afterEach(() => vi.unstubAllGlobals())

it('versions every scoped source, persists the version seen by the Teacher and preserves the legacy hash chain', async () => {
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
    for (const name of (await readdir(migrations)).sort().filter(name => name.endsWith('.sql') && name < migration)) {
      await db.exec(await readFile(new URL(name, migrations), 'utf8'))
    }
    await db.exec(`
      insert into auth.users (id) values ('${student}'), ('${otherStudent}');
      insert into public.decisions
        (recorded_at, student_id, course_id, turn_id, agent, proposed_move, verdict, ruled_move,
         rule_id, reason_code, masteries, unlocked_module_ids, verify_shield_on)
      values (now(), '${student}', 'intro_python', gen_random_uuid(), 'teacher', 'answer_question', 'allow',
              'answer_question', 'role_table', 'ROLE_PERMITTED', '[]', '[]', true);
    `)
    const legacy = (await db.query('select id, content_hash, previous_hash from public.decisions')).rows
    const sql = await readFile(new URL(migration, migrations), 'utf8')
    await db.exec(sql)
    await db.exec(sql)
    expect((await db.query('select id, content_hash, previous_hash from public.decisions')).rows).toEqual(legacy)
    expect((await db.query('select state_version from public.decisions')).rows).toEqual([{ state_version: null }])
    const permissions = await db.query(`select
      has_function_privilege('anon', 'public.learning_state_sources(uuid,text)', 'execute') as anon,
      has_function_privilege('authenticated', 'public.learning_state_sources(uuid,text)', 'execute') as authenticated,
      has_function_privilege('service_role', 'public.learning_state_sources(uuid,text)', 'execute') as server`)
    expect(permissions.rows).toEqual([{ anon: false, authenticated: false, server: true }])

    // Only the HTTP transport is replaced: the production stores execute against the migrated database.
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init)
      const url = new URL(request.url)
      const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } })
      if (url.pathname.endsWith('/rpc/learning_state_sources')) {
        const body = await request.json() as { p_student_id: string, p_course_id: string }
        const result = await db.query<{ sources: unknown }>('select public.learning_state_sources($1, $2) as sources', [body.p_student_id, body.p_course_id])
        return json(result.rows[0]!.sources)
      }
      if (url.pathname.endsWith('/rpc/verify_decision_chain')) {
        return json((await db.query<{ broken: string | null }>('select public.verify_decision_chain() as broken')).rows[0]!.broken)
      }
      if (!url.pathname.endsWith('/decisions')) throw new Error(`Unexpected request: ${url.pathname}`)
      if (request.method === 'POST') {
        const row = await request.json() as Record<string, unknown>
        const entries = Object.entries(row)
        // Column names originate from the production adapter, never from a request body in the app.
        if (entries.some(([key]) => !/^[a-z_]+$/.test(key))) throw new Error('Unexpected column')
        await db.query(`insert into public.decisions (${entries.map(([key]) => key).join(',')}) values (${entries.map((_, index) => `$${index + 1}`).join(',')})`,
          entries.map(([, value]) => value !== null && typeof value === 'object' ? JSON.stringify(value) : value))
        return new Response(null, { status: 201 })
      }
      const idFilter = url.searchParams.get('id')
      if (idFilter?.startsWith('eq.')) return json((await db.query('select * from public.decisions where id = $1', [idFilter.slice(3)])).rows)
      if (idFilter?.startsWith('lt.')) return json((await db.query('select * from public.decisions where id < $1 order by id desc limit 1', [idFilter.slice(3)])).rows)
      const rows = await db.query('select * from public.decisions where student_id = $1 and course_id = $2 order by recorded_at desc, id desc',
        [url.searchParams.get('student_id')?.slice(3) ?? student, url.searchParams.get('course_id')!.slice(3)])
      return json(rows.rows)
    })
    const connection = { url: 'http://database.test', secretKey: 'test-secret' }
    const sources = createSupabaseLearningStateSourceStore(connection)
    const decisions = createSupabaseDecisionLogStore({ ...connection, courseId: pythonCourse.id })
    const input = { course: pythonCourse, sources: { stateVersions: sources } }
    const version = async () => (await learningContext(scope, input)).stateVersion
    let previous = await version()
    expect(await version()).toBe(previous)
    const changes = [
      `insert into public.evidence (student_id, course_id, module_id, exercise_id, attempt, tests_passed, tests_total) values ('${student}', 'intro_python', 'getting_started', 'first', 1, 0, 1)`,
      `insert into public.submissions (id, student_id, course_id, module_id, exercise_id, code, results, outcome) values ('${submission}', '${student}', 'intro_python', 'getting_started', 'first', 'print(1)', '[]', 'failed')`,
      `insert into public.quiz_answers (student_id, course_id, module_id, question_id, choice, correct) values ('${student}', 'intro_python', 'getting_started', 'q1', 0, false)`,
      `insert into public.quiz_retries (student_id, course_id, module_id, question_id, choice, correct, event_id) values ('${student}', 'intro_python', 'getting_started', 'q1', 1, false, gen_random_uuid())`,
      `insert into public.activity_log (student_id, course_id, event_type, created_at) values ('${student}', 'intro_python', 'code_run', '2000-01-01')`,
      `insert into public.co_learner_runs (turn_id, student_id, course_id, module_id, exercise_id, source, evidence_ref, started_at, model_ms, verification_ms, outcome) values ('${run}', '${student}', 'intro_python', 'getting_started', 'first', 'submission', '${submission}', now(), 1, 1, 'blocked')`,
      `insert into public.mistake_records (turn_id, student_id, course_id, module_id, exercise_id, source, evidence_ref, error_kind, observation, confidence) values ('${run}', '${student}', 'intro_python', 'getting_started', 'first', 'submission', '${submission}', 'logic', 'Wrong value.', 'high')`,
      `insert into public.course_history (course_id, action, actor_email) values ('intro_python', 'published', 'teacher@example.com')`,
      `update public.courses set spec = jsonb_set(spec, '{masteryThreshold}', '0.8') where id = 'intro_python'`,
    ]
    for (const change of changes) {
      await db.exec(change)
      const next = await version()
      expect(next, change).not.toBe(previous)
      expect(await version()).toBe(next)
      previous = next
    }
    // Same records in another student or course never invalidate this student's version.
    await db.exec(`
      insert into public.courses (id, title, spec) values ('other_course', 'Other', '{"courseId":"other_course","title":"Other"}');
      insert into public.activity_log (student_id, course_id, event_type) values
        ('${otherStudent}', 'intro_python', 'code_run'), ('${student}', 'other_course', 'code_run');
    `)
    expect(await version()).toBe(previous)
    // A second backdated activity still changes the version, even though it is not newest by time.
    await db.exec(`insert into public.activity_log (student_id, course_id, event_type, created_at) values ('${student}', 'intro_python', 'code_run', '1999-01-01')`)
    expect(await version()).not.toBe(previous)

    const agents = createFakeAgents({ proposal: { type: 'explain_concept', scope: 'getting_started' }, text: 'A program is a list of steps.' })
    await handleTurn({ sessionStudentId: student, body: { event: 'message', text: 'What is a program?' } },
      createMemoryConversationStore({ [student]: 'An' }), agents, { decisions, stateVersions: sources })
    const seen = agents.exchanges.find(exchange => exchange.phase === 'propose')!.context.learning.stateVersion
    const logged = await decisions.list({ studentId: student })
    expect(logged.filter(row => row.stateVersion)).not.toHaveLength(0)
    expect(logged.filter(row => row.stateVersion).every(row => row.stateVersion === seen)).toBe(true)
    expect(logged.filter(row => !row.stateVersion)).toHaveLength(1)
    expect(await version()).not.toBe(seen)
    expect(await decisions.chain()).toEqual({ status: 'verified' })
    await db.exec(`update public.decisions set state_version = repeat('f', 64) where state_version is not null`)
    expect(await decisions.chain()).toMatchObject({ status: 'broken', reason: 'edited', decision: { stateVersion: 'f'.repeat(64) } })
  }
  finally {
    await db.close()
  }
})
