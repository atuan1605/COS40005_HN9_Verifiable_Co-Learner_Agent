-- InterOn (Spec 11, ADR 0027): the course's question count, the Interview locks, the Interviews
-- with their turns and analysis. Only the server reads or writes them. Deleting a student removes
-- all of theirs through `on delete cascade`, which public.delete_student_records relies on.

create table public.interview_settings (
  course_id text primary key references public.courses (id) on delete cascade,
  question_count integer not null constraint interview_settings_question_count check (question_count between 3 and 15)
);

-- A student with no row, or a null start_by, is locked. Whether a window has passed is worked out
-- when read.
create table public.interview_locks (
  course_id text not null references public.courses (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  start_by timestamptz,
  primary key (course_id, student_id)
);

create table public.interviews (
  id uuid primary key default gen_random_uuid(),
  course_id text not null references public.courses (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  question_count integer not null constraint interviews_question_count check (question_count between 3 and 15),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  end_reason text constraint interviews_end_reason check (end_reason in ('completed', 'ended_by_student', 'locked_by_lecturer', 'abandoned')),
  analysis_status text not null default 'none' constraint interviews_analysis_status check (analysis_status in ('none', 'pending', 'ready', 'failed')),
  analysis jsonb,
  analysis_claimed_at timestamptz,
  input_tokens integer,
  output_tokens integer,
  constraint interviews_ended check ((ended_at is null) = (end_reason is null)),
  constraint interviews_analysis_ready check ((analysis_status = 'ready') = (analysis is not null))
);

create unique index interviews_one_open on public.interviews (course_id, student_id) where ended_at is null;
create index interviews_of_student on public.interviews (student_id, course_id, started_at desc);

create table public.interview_turns (
  interview_id uuid not null references public.interviews (id) on delete cascade,
  number integer not null constraint interview_turns_number check (number between 1 and 15),
  question text not null,
  asked_at timestamptz not null,
  module_id text not null,
  not_yet_studied boolean not null,
  answer text,
  answered_at timestamptz,
  pasted boolean not null default false,
  primary key (interview_id, number),
  constraint interview_turns_answered check ((answer is null) = (answered_at is null))
);

alter table public.interview_settings enable row level security;
alter table public.interview_locks enable row level security;
alter table public.interviews enable row level security;
alter table public.interview_turns enable row level security;
revoke all on table public.interview_settings, public.interview_locks, public.interviews, public.interview_turns
  from public, anon, authenticated;
grant all on table public.interview_settings, public.interview_locks, public.interviews, public.interview_turns
  to service_role;

-- The staff access log also records the opening of a student's Interviews.
alter table public.staff_access_log drop constraint staff_access_log_opened;
alter table public.staff_access_log
  add constraint staff_access_log_opened check (opened in ('student_review', 'student_conversation', 'knowledge_tracing', 'interviews'));

create function public.interview_question_count(p_course text)
returns integer
language sql
stable
set search_path = ''
as $$
  select coalesce((select question_count from public.interview_settings where course_id = p_course), 5);
$$;

create function public.set_interview_question_count(p_course text, p_count integer)
returns void
language sql
set search_path = ''
as $$
  insert into public.interview_settings (course_id, question_count) values (p_course, p_count)
  on conflict (course_id) do update set question_count = excluded.question_count;
$$;

create function public.interview_locks_of(p_course text, p_students uuid[])
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('studentId', asked.id, 'startBy', held.start_by) order by asked.place), '[]'::jsonb)
  from unnest(p_students) with ordinality as asked(id, place)
  left join public.interview_locks as held on held.course_id = p_course and held.student_id = asked.id;
$$;

-- An unlock and a start of one student take the same lock, so neither acts on what the other is
-- changing. Held until the transaction ends.
create function private.hold_interview_lock(p_course text, p_student uuid)
returns void
language sql
set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('interview:' || p_course || ':' || p_student::text, 0));
$$;

create function public.unlock_interviews(p_course text, p_students uuid[], p_start_by timestamptz)
returns void
language plpgsql
set search_path = ''
as $$
declare
  student uuid;
begin
  -- Sorted, so two unlocks of a class cannot wait on each other.
  for student in select distinct listed.id from unnest(p_students) as listed(id) order by listed.id loop
    perform private.hold_interview_lock(p_course, student);
    if not exists (
      select 1 from public.interviews
      where course_id = p_course and student_id = student and ended_at is null
    ) then
      insert into public.interview_locks (course_id, student_id, start_by) values (p_course, student, p_start_by)
      on conflict (course_id, student_id) do update set start_by = excluded.start_by;
    end if;
  end loop;
end;
$$;

create function public.lock_interviews(p_course text, p_students uuid[])
returns void
language sql
set search_path = ''
as $$
  update public.interview_locks set start_by = null where course_id = p_course and student_id = any (p_students);
$$;

-- An Interview as the store reads it. Null when the course has none with this id.
create function public.read_interview(p_course text, p_interview uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', sitting.id,
    'studentId', sitting.student_id,
    'questionCount', sitting.question_count,
    'startedAt', sitting.started_at,
    'endedAt', sitting.ended_at,
    'endReason', sitting.end_reason,
    'analysisStatus', sitting.analysis_status,
    'analysis', sitting.analysis,
    'turns', coalesce((
      select jsonb_agg(jsonb_build_object(
        'number', turn.number,
        'question', turn.question,
        'askedAt', turn.asked_at,
        'moduleId', turn.module_id,
        'notYetStudied', turn.not_yet_studied,
        'answer', turn.answer,
        'answeredAt', turn.answered_at,
        'pasted', turn.pasted
      ) order by turn.number)
      from public.interview_turns as turn
      where turn.interview_id = sitting.id
    ), '[]'::jsonb)
  )
  from public.interviews as sitting
  where sitting.id = p_interview and sitting.course_id = p_course;
$$;

-- One value rather than rows, so no row limit of the API cuts a class short.
create function public.interviews_of(p_course text, p_students uuid[])
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.read_interview(p_course, sitting.id) order by sitting.started_at desc, sitting.id desc), '[]'::jsonb)
  from public.interviews as sitting
  where sitting.course_id = p_course and sitting.student_id = any (p_students);
$$;

create function public.start_interview(p_course text, p_student uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  sitting uuid;
begin
  perform private.hold_interview_lock(p_course, p_student);

  select id into sitting from public.interviews
  where course_id = p_course and student_id = p_student and ended_at is null;
  if found then
    return public.read_interview(p_course, sitting);
  end if;

  -- The unlock is used up only if it still holds, so a lock that lands first wins.
  update public.interview_locks set start_by = null
  where course_id = p_course and student_id = p_student and start_by >= now();
  if not found then
    return null;
  end if;

  insert into public.interviews (course_id, student_id, question_count)
  values (p_course, p_student, public.interview_question_count(p_course))
  returning id into sitting;
  return public.read_interview(p_course, sitting);
end;
$$;

-- A change to the turns or the end holds the Interview's row, so an answer cannot land beside the
-- end that decides whether an analysis is wanted.
create function private.open_interview(p_course text, p_interview uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  ended timestamptz;
begin
  select ended_at into ended from public.interviews
  where id = p_interview and course_id = p_course
  for update;
  return found and ended is null;
end;
$$;

create function public.add_interview_question(
  p_course text, p_interview uuid, p_number integer, p_question text,
  p_asked_at timestamptz, p_module text, p_not_yet_studied boolean
)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  if private.open_interview(p_course, p_interview) then
    insert into public.interview_turns (interview_id, number, question, asked_at, module_id, not_yet_studied)
    values (p_interview, p_number, p_question, p_asked_at, p_module, p_not_yet_studied)
    on conflict (interview_id, number) do nothing;
  end if;
  return public.read_interview(p_course, p_interview);
end;
$$;

create function public.answer_interview_question(
  p_course text, p_interview uuid, p_number integer, p_answer text,
  p_answered_at timestamptz, p_pasted boolean
)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  if private.open_interview(p_course, p_interview) then
    update public.interview_turns set answer = p_answer, answered_at = p_answered_at, pasted = p_pasted
    where interview_id = p_interview and number = p_number and answer is null;
  end if;
  return public.read_interview(p_course, p_interview);
end;
$$;

create function public.end_interview(p_course text, p_interview uuid, p_reason text, p_ended_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  if private.open_interview(p_course, p_interview) then
    update public.interviews set
      ended_at = p_ended_at,
      end_reason = p_reason,
      analysis_status = case
        when exists (select 1 from public.interview_turns where interview_id = p_interview and answer is not null) then 'pending'
        else 'none'
      end
    where id = p_interview;
  end if;
  return public.read_interview(p_course, p_interview);
end;
$$;

create function public.claim_interview_analysis(p_course text, p_interview uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update public.interviews set analysis_status = 'pending', analysis_claimed_at = now()
  where id = p_interview and course_id = p_course
    and (analysis_status = 'failed'
      or (analysis_status = 'pending' and (analysis_claimed_at is null or analysis_claimed_at < now() - interval '5 minutes')));
  return found;
end;
$$;

create function public.save_interview_analysis(p_course text, p_interview uuid, p_analysis jsonb)
returns void
language sql
set search_path = ''
as $$
  update public.interviews set
    analysis_status = case when p_analysis is null then 'failed' else 'ready' end,
    analysis = p_analysis,
    analysis_claimed_at = null
  where id = p_interview and course_id = p_course and analysis_status in ('pending', 'failed');
$$;

create function public.add_interview_usage(p_course text, p_interview uuid, p_input integer, p_output integer)
returns void
language sql
set search_path = ''
as $$
  update public.interviews set
    input_tokens = case when p_input is null then input_tokens else coalesce(input_tokens, 0) + p_input end,
    output_tokens = case when p_output is null then output_tokens else coalesce(output_tokens, 0) + p_output end
  where id = p_interview and course_id = p_course;
$$;

do $$
declare
  signature regprocedure;
begin
  for signature in
    select procedure.oid::regprocedure
    from pg_catalog.pg_proc as procedure
    join pg_catalog.pg_namespace as namespace on namespace.oid = procedure.pronamespace
    where (namespace.nspname = 'public' and procedure.proname in (
      'interview_question_count', 'set_interview_question_count', 'interview_locks_of', 'unlock_interviews',
      'lock_interviews', 'read_interview', 'interviews_of', 'start_interview', 'add_interview_question',
      'answer_interview_question', 'end_interview', 'claim_interview_analysis', 'save_interview_analysis',
      'add_interview_usage'))
      or (namespace.nspname = 'private' and procedure.proname in ('hold_interview_lock', 'open_interview'))
  loop
    execute pg_catalog.format('revoke all on function %s from public, anon, authenticated', signature);
    execute pg_catalog.format('grant execute on function %s to service_role', signature);
  end loop;
end;
$$;
