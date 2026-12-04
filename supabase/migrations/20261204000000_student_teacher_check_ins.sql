-- Teacher check-ins is the student's choice to let the Teacher check in unasked
-- during a Quiet period (Spec 06). It is on until the student turns it off in
-- their profile, and the student handler is the only writer.
alter table public.students
  add column teacher_check_ins boolean not null default true;
