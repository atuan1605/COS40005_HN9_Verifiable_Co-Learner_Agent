-- The Co-learner is an agent of its own: the VerifyShield's check on each of its analyses is a
-- decision in the decision log, its raw output is kept for staff, and the Teacher gets a run log
-- like the Co-learner's so the administrator's Agents page can show both.

-- 1. Co-learner decisions. A ruled analysis is allowed, trimmed or blocked. The hash covers the
-- agent and verdict columns, so the rows already chained keep what they say; only new values are
-- added.
alter table public.decisions drop constraint decisions_agent;
alter table public.decisions
  add constraint decisions_agent check (agent in ('teacher', 'co_learner', 'deskmate'));

alter table public.decisions drop constraint decisions_verdict;
alter table public.decisions
  add constraint decisions_verdict check (verdict in ('allow', 'block', 'downgrade', 'trim'));

-- Only an analysis is trimmed, and only the Co-learner's decisions are analyses.
alter table public.decisions
  add constraint decisions_trim_is_co_learner check (verdict is distinct from 'trim' or agent = 'co_learner');

-- 2. The Co-learner's output as the model returned it, before the VerifyShield screened it.
-- Null on a timeout, a failed call, and every run stored before it was kept.
alter table public.co_learner_runs
  add column raw_output text check (raw_output is null or char_length(raw_output) <= 20000);

-- 3. One row per Teacher call: a proposing turn (propose and render) or the plan asked for when a
-- module opens. It keeps no prompt, reply or code.
create table public.teacher_runs (
  turn_id uuid primary key,
  student_id uuid not null references public.students (id) on delete cascade,
  course_id text not null references public.courses (id) on delete cascade,
  module_id text not null,
  phase text not null check (phase in ('turn', 'plan')),
  started_at timestamptz not null,
  model_ms integer not null check (model_ms >= 0),
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  outcome text not null check (outcome in ('ok', 'quiet', 'step_cap', 'failed')),
  verdict text check (verdict in ('allow', 'block', 'downgrade'))
);

create index teacher_runs_started_at on public.teacher_runs (started_at desc, turn_id desc);

alter table public.teacher_runs enable row level security;
revoke all on table public.teacher_runs from public, anon, authenticated, service_role;
grant select, insert on table public.teacher_runs to service_role;

-- The administrator's Teacher cost and failure totals, summed over every run that started at or
-- after p_since, or over every run when it is null. Only the server may call it.
create function public.teacher_run_totals(p_since timestamptz default null)
returns table (runs bigint, failed bigint, step_cap bigint, input_tokens bigint, output_tokens bigint)
language sql
stable
set search_path = ''
as $$
  select
    count(*),
    count(*) filter (where run.outcome = 'failed'),
    count(*) filter (where run.outcome = 'step_cap'),
    coalesce(sum(run.input_tokens), 0),
    coalesce(sum(run.output_tokens), 0)
  from public.teacher_runs as run
  where p_since is null or run.started_at >= p_since;
$$;

revoke all on function public.teacher_run_totals(timestamptz) from public, anon, authenticated;
grant execute on function public.teacher_run_totals(timestamptz) to service_role;
