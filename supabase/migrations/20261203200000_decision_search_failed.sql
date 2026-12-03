-- A Teacher passage search that fails is recorded as its own outcome,
-- 'search_failed': not a ruling, so it carries no verdict and no rule, and its
-- reason code is exactly SEARCH_FAILED. It can never read as a retrieval that
-- succeeded. private.decision_content_hash is unchanged: it already names the
-- outcome, so stored rows keep their hashes.

alter table public.decisions drop constraint if exists decisions_outcome;
alter table public.decisions
  add constraint decisions_outcome check (
    (outcome = 'ruled' and verdict is not null and rule_id is not null and reason_code is not null)
    or (outcome = 'step_cap' and verdict is null and rule_id is null and reason_code is null)
    or (outcome = 'search_failed' and verdict is null and rule_id is null and reason_code is not distinct from 'SEARCH_FAILED')
  );
