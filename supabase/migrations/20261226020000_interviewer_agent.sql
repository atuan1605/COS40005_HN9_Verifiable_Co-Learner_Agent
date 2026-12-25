-- The Interviewer (ADR 0027) is an agent of its own: the VerifyShield's checks on its questions
-- and analyses are decisions in the decision log, and it has its own model name in per-agent mode.

-- 1. Interviewer decisions. The hash covers the agent and verdict columns, so the rows already
-- chained keep what they say; only new values are added.
alter table public.decisions drop constraint decisions_agent;
alter table public.decisions
  add constraint decisions_agent check (agent in ('teacher', 'co_learner', 'interviewer'));

-- Only an analysis is trimmed, and the Interviewer writes one too.
alter table public.decisions drop constraint decisions_trim_is_co_learner;
alter table public.decisions
  add constraint decisions_trim_is_co_learner
  check (verdict is distinct from 'trim' or agent in ('co_learner', 'interviewer'));

-- 2. The Interviewer's model name. Null in shared mode, and on per-agent settings saved before
-- there was an Interviewer, which use the Teacher's name.
alter table public.model_settings
  add column interviewer_model_name text,
  add constraint model_settings_interviewer_name check (
    interviewer_model_name is null
    or (model_mode = 'perAgent' and interviewer_model_name ~ '[^[:space:]]')
  );
