-- Two tables fewer. The functions the server calls keep their names, arguments
-- and answers, so the app that is already running is not affected.

-- 1. A student's number and campus changes were kept in two tables of the same
-- shape. One table now holds both, told apart by the field that changed.
create table public.student_changes (
  id bigint generated always as identity primary key,
  student_id uuid not null,
  field text not null,
  old_value text,
  new_value text not null,
  actor_email text not null,
  changed_at timestamptz not null default now(),
  constraint student_changes_field check (field in ('student_number', 'campus'))
);

alter table public.student_changes enable row level security;
revoke all on table public.student_changes from public, anon, authenticated;
grant all on table public.student_changes to service_role;
revoke all on sequence public.student_changes_id_seq from public, anon, authenticated;
grant usage, select on sequence public.student_changes_id_seq to service_role;

-- No change may be recorded in the old tables between the copy and the drop.
-- LOCK TABLE stands in a DO block: `supabase db push` refuses it on its own.
do $$ begin
  lock table public.student_number_changes, public.campus_changes in access exclusive mode;
end $$;

insert into public.student_changes (student_id, field, old_value, new_value, actor_email, changed_at)
select student_id, field, old_value, new_value, actor_email, changed_at
from (
  select student_id, 'student_number' as field, old_number as old_value, new_number as new_value, actor_email, changed_at, id
  from public.student_number_changes
  union all
  select student_id, 'campus', old_campus, new_campus, actor_email, changed_at, id
  from public.campus_changes
) as earlier
order by changed_at, field, id;

create or replace function private.set_student_number(actor_email text, target uuid, new_number text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_number text;
begin
  select student_number into old_number
  from public.students
  where id = target
  for update;
  if not found then
    return 'not-found';
  end if;
  if new_number is null or new_number !~ '^SWB[0-9]{4,}$' then
    return 'invalid';
  end if;
  if old_number is not distinct from new_number then
    return 'unchanged';
  end if;
  if exists (select 1 from public.students where student_number = new_number and id <> target) then
    return 'duplicate';
  end if;
  if exists (select 1 from private.student_number_assignments where student_number = new_number and student_id <> target) then
    return 'used';
  end if;
  update public.students set student_number = new_number where id = target;
  insert into private.student_number_assignments (student_number, student_id)
  values (new_number, target)
  on conflict (student_number) do nothing;
  insert into public.student_changes (student_id, field, old_value, new_value, actor_email)
  values (target, 'student_number', old_number, new_number, actor_email);
  return 'changed';
end;
$$;

create or replace function private.set_student_campus(actor_email text, target uuid, new_campus text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_campus text;
begin
  if new_campus is null or new_campus not in ('Hanoi', 'Da Nang', 'Ho Chi Minh City', 'Can Tho') then
    return 'invalid';
  end if;
  select campus into old_campus
  from public.students
  where id = target
  for update;
  if not found then
    return 'not-found';
  end if;
  if old_campus is not distinct from new_campus then
    return 'unchanged';
  end if;
  update public.students set campus = new_campus where id = target;
  insert into public.student_changes (student_id, field, old_value, new_value, actor_email)
  values (target, 'campus', old_campus, new_campus, actor_email);
  return 'changed';
end;
$$;

create or replace function public.delete_student_records(target uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  decision record;
  prior_hash text := 'genesis';
  after_removed boolean := false;
begin
  if not exists (select 1 from public.students as student where student.id = target) then
    return 'not-found';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(872341);

  for decision in
    select existing.id, existing.student_id, existing.content_hash
    from public.decisions as existing
    order by existing.id
  loop
    if decision.student_id = target then
      after_removed := true;
    else
      if after_removed then
        update public.decisions as stored
        set previous_hash = prior_hash
        where stored.id = decision.id;
        after_removed := false;
      end if;
      prior_hash := decision.content_hash;
    end if;
  end loop;

  delete from public.decisions as removed where removed.student_id = target;
  delete from public.activity_log as removed where removed.student_id = target;
  delete from public.staff_access_log as removed where removed.student_id = target;
  delete from public.student_changes as removed where removed.student_id = target;

  delete from auth.users as removed where removed.id = target;
  return 'deleted';
end;
$$;

drop table public.student_number_changes;
drop table public.campus_changes;

-- 2. interview_settings held one number for each course, so the course holds it.
alter table public.courses
  add column interview_question_count integer not null default 5,
  add constraint courses_interview_question_count check (interview_question_count between 3 and 15);

do $$ begin
  lock table public.interview_settings in access exclusive mode;
end $$;

update public.courses as course
set interview_question_count = setting.question_count
from public.interview_settings as setting
where setting.course_id = course.id;

create or replace function public.interview_question_count(p_course text)
returns integer
language sql
stable
set search_path = ''
as $$
  select coalesce((select course.interview_question_count from public.courses as course where course.id = p_course), 5);
$$;

create or replace function public.set_interview_question_count(p_course text, p_count integer)
returns void
language sql
set search_path = ''
as $$
  update public.courses set interview_question_count = p_count where id = p_course;
$$;

drop table public.interview_settings;
