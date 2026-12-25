-- The Teacher's plan for one student's day in one course (ADR 0028): one to three steps, written once
-- and never updated. `day` is the Vietnam date. When two requests make a plan at once, the unique
-- key keeps the first.

create table public.daily_plans (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  course_id text not null references public.courses (id) on delete cascade,
  day date not null,
  -- Each step: { moduleId, kind, ref, reason?: { findingId, text } }.
  steps jsonb not null,
  -- Whether the Teacher chose the steps or the server took the next items in order.
  source text not null,
  -- The turn whose decision-log entries ruled on the plan; null when no model was asked.
  decision_turn_id uuid,
  created_at timestamptz not null default now(),
  constraint daily_plans_student_course_day unique (student_id, course_id, day),
  constraint daily_plans_source check (source in ('teacher', 'fallback')),
  constraint daily_plans_steps check (
    case when jsonb_typeof(steps) = 'array' then jsonb_array_length(steps) between 1 and 3 else false end
  )
);

alter table public.daily_plans enable row level security;

revoke all on table public.daily_plans from public, anon, authenticated, service_role;
grant select, insert on table public.daily_plans to service_role;
