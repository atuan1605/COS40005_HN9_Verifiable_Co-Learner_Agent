-- The Deskmate is gone: no message is written by it, no student message is addressed to an
-- agent, and nothing reads the per-student switch.
--
-- The decisions table is left alone. The decision chain hashes `agent` and `addressed_agent`
-- (private.decision_content_hash), so rewriting, deleting or dropping them for the rows already
-- recorded would break public.verify_decision_chain(). Those rows keep what they say.

drop table if exists public.deskmate_settings;

alter table public.messages drop constraint if exists messages_addressed_agent_known;
alter table public.messages drop column if exists addressed_agent;

alter table public.messages drop constraint messages_author;
alter table public.messages add constraint messages_author
  check (author in ('student', 'teacher', 'event'));

alter table public.messages drop constraint messages_approved_move;
alter table public.messages add constraint messages_approved_move check (
  (author in ('student', 'event') and approved_move is null)
  or author = 'teacher'
);
