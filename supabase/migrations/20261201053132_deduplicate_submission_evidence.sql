-- A stable attempt key lets an interrupted submission replay its existing
-- evidence. Historical rows have no key and keep their original attempt order.
alter table public.evidence
  add column submission_attempt_id uuid;

create unique index evidence_submission_attempt_id_unique
  on public.evidence (student_id, course_id, module_id, exercise_id, submission_attempt_id)
  where submission_attempt_id is not null;

alter table public.submissions
  add column submission_attempt_id uuid;

create unique index submissions_attempt_id_unique
  on public.submissions (student_id, course_id, module_id, exercise_id, submission_attempt_id)
  where submission_attempt_id is not null;

-- Run, submission and quiz practice requests also carry an event key. Existing activity
-- without a key keeps its append-only identity.
create unique index activity_log_learning_event_unique
  on public.activity_log (student_id, course_id, event_type, (payload->>'eventId'))
  where event_type in ('run_finished', 'quiz_answered', 'submitted') and payload->>'eventId' is not null;
