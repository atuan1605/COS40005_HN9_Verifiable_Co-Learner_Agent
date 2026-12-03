-- The staff access log also records the opening of one module's Knowledge
-- Tracing, which, like a conversation, keeps the module it showed.

alter table public.staff_access_log drop constraint staff_access_log_opened;
alter table public.staff_access_log drop constraint staff_access_log_module;
alter table public.staff_access_log
  add constraint staff_access_log_opened check (opened in ('student_review', 'student_conversation', 'knowledge_tracing')),
  add constraint staff_access_log_module check ((opened in ('student_conversation', 'knowledge_tracing')) = (module_id is not null));
