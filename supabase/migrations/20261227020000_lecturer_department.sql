-- The department a lecturer works in. It is empty until the lecturer chooses it
-- in their profile; the server accepts it from a lecturer only.
alter table public.students
  add column department text
  check (department in ('Computer Science', 'Business', 'Media'));

-- The lecturer of each course now comes with their department. Replacing the
-- view keeps its grants: the server key reads it, and nobody else.
create or replace view public.course_lecturers
with (security_invoker = false)
as
select course.id as course_id, profile.display_name as name, profile.department
from public.courses as course
join auth.users as account on lower(account.email) = lower(course.owner_email)
join public.students as profile on profile.id = account.id;
