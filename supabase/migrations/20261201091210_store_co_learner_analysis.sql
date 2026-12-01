create table public.co_learner_runs (
  turn_id uuid primary key,
  student_id uuid not null references public.students (id) on delete cascade,
  course_id text not null references public.courses (id) on delete cascade,
  module_id text not null,
  exercise_id text not null,
  source text not null check (source = 'submission'),
  evidence_ref text not null,
  started_at timestamptz not null,
  model_ms integer not null check (model_ms >= 0),
  verification_ms integer not null check (verification_ms >= 0),
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  outcome text not null check (outcome in ('ok', 'timeout', 'blocked')),
  verdict text check (verdict in ('allow', 'trim', 'block')),
  checked_analysis jsonb,
  unique (student_id, course_id, source, evidence_ref),
  check (
    (outcome = 'ok' and verdict is not null and verdict in ('allow', 'trim') and checked_analysis is not null)
    or (outcome = 'timeout' and verdict is null and checked_analysis is null)
    or (outcome = 'blocked' and (verdict is null or verdict = 'block') and checked_analysis is null)
  )
);

create table public.mistake_records (
  id uuid primary key default gen_random_uuid(),
  turn_id uuid not null references public.co_learner_runs (turn_id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  course_id text not null references public.courses (id) on delete cascade,
  module_id text not null,
  exercise_id text not null,
  source text not null check (source = 'submission'),
  evidence_ref text not null,
  error_kind text not null check (error_kind in ('syntax', 'runtime', 'logic', 'concept', 'strategy', 'slip')),
  detected_by text not null default 'co_learner' check (detected_by = 'co_learner'),
  observation text not null check (char_length(observation) between 1 and 240),
  confidence text not null check (confidence in ('low', 'medium', 'high')),
  recorded_at timestamptz not null default now()
);

create index co_learner_runs_course_student_time on public.co_learner_runs (course_id, student_id, started_at desc);
create index mistake_records_course_student_time on public.mistake_records (course_id, student_id, recorded_at desc);
create index mistake_records_run on public.mistake_records (turn_id);

alter table public.co_learner_runs enable row level security;
alter table public.mistake_records enable row level security;
revoke all on table public.co_learner_runs, public.mistake_records from public, anon, authenticated, service_role;
grant select, insert on table public.co_learner_runs, public.mistake_records to service_role;

-- One insert commits the run and its checked records together. The trigger
-- runs with the server role's existing permissions.
create function private.record_checked_mistakes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.submissions as evidence
    where evidence.id = new.evidence_ref::uuid
      and evidence.student_id = new.student_id
      and evidence.course_id = new.course_id
      and evidence.module_id = new.module_id
      and evidence.exercise_id = new.exercise_id
      and evidence.outcome = 'failed'
  ) then
    raise check_violation using message = 'Analysis requires a checked submission in this course and exercise.';
  end if;

  if new.checked_analysis is not null then
    if jsonb_typeof(new.checked_analysis->'mistakes') is distinct from 'array'
      or jsonb_array_length(new.checked_analysis->'mistakes') not between 1 and 3 then
      raise check_violation using message = 'A checked analysis requires one to three observations.';
    end if;
    if exists (
      select 1 from jsonb_array_elements(new.checked_analysis->'mistakes') as mistake
      where (mistake->>'evidenceRef') is distinct from new.evidence_ref
    ) then
      raise check_violation using message = 'Each observation must refer to the checked evidence.';
    end if;

    insert into public.mistake_records (
      turn_id, student_id, course_id, module_id, exercise_id, source, evidence_ref, error_kind, observation, confidence
    )
    select new.turn_id, new.student_id, new.course_id, new.module_id, new.exercise_id, new.source,
      new.evidence_ref, mistake->>'errorKind', mistake->>'observation', mistake->>'confidence'
    from jsonb_array_elements(new.checked_analysis->'mistakes') as mistake;
  end if;
  return new;
end;
$$;

revoke all on function private.record_checked_mistakes() from public, anon, authenticated;

create trigger store_checked_mistakes
  after insert on public.co_learner_runs
  for each row execute function private.record_checked_mistakes();
