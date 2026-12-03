-- A Teacher run whose Response package the VerifyShield blocked ends as its own outcome (ADR 0023).
alter table public.teacher_runs drop constraint teacher_runs_outcome_check;
alter table public.teacher_runs add constraint teacher_runs_outcome_check
  check (outcome in ('ok', 'quiet', 'step_cap', 'failed', 'blocked'));
