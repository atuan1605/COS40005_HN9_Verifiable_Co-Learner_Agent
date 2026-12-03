-- Additive audit metadata. No existing decision or stored hash is rewritten.
alter table public.decisions
  add column if not exists state_version text
    check (state_version is null or state_version ~ '^[0-9a-f]{64}$');

-- One MVCC snapshot of all source watermarks, including failed/blocked Co-learner
-- runs and Quiz retries. Count detects an append even with a backdated timestamp.
-- No record text is returned. Only the existing server role can call this read.
create or replace function public.learning_state_sources(p_student_id uuid, p_course_id text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with records as (
    select 'evidence' as source, id::text as record_id, recorded_at as recorded_at
    from public.evidence where student_id = p_student_id and course_id = p_course_id
    union all
    select 'submissions' as source, id::text as record_id, created_at as recorded_at
    from public.submissions where student_id = p_student_id and course_id = p_course_id
    union all
    select 'quiz_answers' as source, id::text as record_id, recorded_at as recorded_at
    from public.quiz_answers where student_id = p_student_id and course_id = p_course_id
    union all
    select 'quiz_retries' as source, id::text as record_id, recorded_at as recorded_at
    from public.quiz_retries where student_id = p_student_id and course_id = p_course_id
    union all
    select 'activity_log' as source, id::text as record_id, created_at as recorded_at
    from public.activity_log where student_id = p_student_id and course_id = p_course_id
    union all
    select 'decisions' as source, id::text as record_id, recorded_at as recorded_at
    from public.decisions where student_id = p_student_id and course_id = p_course_id
    union all
    select 'co_learner_runs' as source, turn_id::text as record_id, started_at as recorded_at
    from public.co_learner_runs where student_id = p_student_id and course_id = p_course_id
    union all
    select 'mistake_records' as source, id::text as record_id, recorded_at as recorded_at
    from public.mistake_records where student_id = p_student_id and course_id = p_course_id
  ), ranked as (
    select source, record_id, recorded_at,
      count(*) over (partition by source) as record_count,
      row_number() over (partition by source order by recorded_at desc, record_id desc) as position
    from records
  )
  select pg_catalog.jsonb_build_object(
    'courseHistoryId', (
      select id::text from public.course_history
      where course_id = p_course_id order by recorded_at desc, id desc limit 1
    ),
    'courseSpec', (select pg_catalog.md5(spec::text) from public.courses where id = p_course_id),
    'sources', coalesce((
      select pg_catalog.jsonb_object_agg(source, pg_catalog.jsonb_build_object(
        'count', record_count::text,
        'newest', record_id,
        'time', pg_catalog.to_char(recorded_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US')
      ))
      from ranked where position = 1
    ), '{}'::jsonb)
  );
$$;

revoke all on function public.learning_state_sources(uuid, text) from public, anon, authenticated;
grant execute on function public.learning_state_sources(uuid, text) to service_role;

-- The original hash input is identical for legacy rows. Only a present State
-- version extends the content of a new decision. Existing rows stay untouched.
create or replace function private.decision_content_hash(decision public.decisions)
returns text
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.md5((pg_catalog.jsonb_build_object(
    'addressed_agent', decision.addressed_agent,
    'agent', decision.agent,
    'code_version', decision.code_version,
    'course_history_id', decision.course_history_id,
    'course_id', decision.course_id,
    'id', decision.id,
    'masteries', decision.masteries,
    'mastery_threshold', decision.mastery_threshold,
    'outcome', decision.outcome,
    'proposed_move', decision.proposed_move,
    'proposed_scope', decision.proposed_scope,
    'reason_code', decision.reason_code,
    'recorded_at', pg_catalog.to_char(decision.recorded_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
    'rule_checks', decision.rule_checks,
    'rule_id', decision.rule_id,
    'ruled_move', decision.ruled_move,
    'ruled_scope', decision.ruled_scope,
    'student_id', decision.student_id,
    'tool_trace', decision.tool_trace,
    'turn_id', decision.turn_id,
    'unlocked_module_ids', decision.unlocked_module_ids,
    'verdict', decision.verdict,
    'verify_shield_on', decision.verify_shield_on
  ) || case when decision.state_version is null then '{}'::jsonb
       else pg_catalog.jsonb_build_object('state_version', decision.state_version) end)::text);
$$;
