-- Editor observation is the student's consent for the Co-learner to receive
-- draft code as Editor snapshots (ADR 0022). It is off until the student turns
-- it on in their profile, and the student handler is the only writer.
alter table public.students
  add column editor_observation boolean not null default false;
