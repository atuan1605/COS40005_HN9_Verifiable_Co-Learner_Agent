-- A student who answers a quiz question wrongly may try it again until they
-- get it right, and each retry is evidence for mastery (ADR 0019). The first
-- answer stays in quiz_answers, unchanged; the retries go here, append-only.
-- A retry is written once per client event, and a question takes at most one
-- correct retry: after it, the question is answered and no retry is written.
-- The rows follow the student through `on delete cascade`, like quiz_answers.

create table public.quiz_retries (
  id bigint generated always as identity primary key,
  recorded_at timestamptz not null default now(),
  student_id uuid not null references public.students (id) on delete cascade,
  course_id text not null references public.courses (id),
  module_id text not null,
  question_id text not null,
  choice smallint not null,
  correct boolean not null,
  event_id uuid not null,
  constraint quiz_retries_choice check (choice between 0 and 3),
  constraint quiz_retries_event_key unique (student_id, event_id)
);

create unique index quiz_retries_one_correct
  on public.quiz_retries (student_id, course_id, module_id, question_id)
  where correct;

create index quiz_retries_student_course_module_recorded_at
  on public.quiz_retries (student_id, course_id, module_id, recorded_at, id);

alter table public.quiz_retries enable row level security;

-- Only the secret key reaches it, and nobody rewrites a row of it.
revoke all on table public.quiz_retries from public, anon, authenticated;
grant select, insert, delete on table public.quiz_retries to service_role;
revoke all on sequence public.quiz_retries_id_seq from public, anon, authenticated;
grant usage, select on sequence public.quiz_retries_id_seq to service_role;
