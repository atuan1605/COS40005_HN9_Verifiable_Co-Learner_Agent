-- The former Deskmate's decisions leave the decision log, and no new one can be written.
--
-- This reverses the choice in 20261202090000_remove_deskmate.sql to keep those rows. Each
-- decision names the hash of the one before it, so every decision that followed a deleted one is
-- linked to the decision that remains before it, as public.delete_student_records does.
-- content_hash is not changed, so a row that was edited still shows up in
-- public.verify_decision_chain().
--
-- One block, so it applies whole or not at all: a chain that does not verify before or after
-- raises an exception and nothing is deleted. addressed_agent stays, because the hash covers it.

do $$
declare
  broken bigint;
begin
  -- The lock an insert takes, so no decision joins the chain while it is relinked.
  perform pg_catalog.pg_advisory_xact_lock(872341);

  broken := public.verify_decision_chain();
  if broken is not null then
    raise exception 'The decision chain is already broken at decision %.', broken;
  end if;

  delete from public.decisions where agent = 'deskmate';

  update public.decisions as stored
  set previous_hash = linked.prior_hash
  from (
    select id, lag(content_hash, 1, 'genesis') over (order by id) as prior_hash
    from public.decisions
  ) as linked
  where stored.id = linked.id
    and stored.previous_hash is distinct from linked.prior_hash;

  alter table public.decisions drop constraint if exists decisions_agent;
  alter table public.decisions
    add constraint decisions_agent check (agent in ('teacher', 'co_learner'));

  broken := public.verify_decision_chain();
  if broken is not null then
    raise exception 'The decision chain is broken at decision % after the delete.', broken;
  end if;
end;
$$;
