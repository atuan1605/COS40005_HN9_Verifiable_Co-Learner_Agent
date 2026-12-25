-- The display name of the account that owns each course, shown with its email on /help.
create view public.course_lecturers
with (security_invoker = false)
as
select course.id as course_id, profile.display_name as name
from public.courses as course
join auth.users as account on lower(account.email) = lower(course.owner_email)
join public.students as profile on profile.id = account.id;

revoke all on public.course_lecturers from anon, authenticated;
grant select on public.course_lecturers to service_role;

update public.students
set display_name = 'Dr. Anthony'
where id in (select id from auth.users where email = 'lecturer@example.com');
