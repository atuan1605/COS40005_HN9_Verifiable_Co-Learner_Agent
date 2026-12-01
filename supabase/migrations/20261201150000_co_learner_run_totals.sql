-- The administrator's Co-learner cost and failure totals (ADR 0014), summed over every run that
-- started at or after p_since, or over every run when it is null. It reads no student, evidence or
-- analysis, and only the server may call it.
create function public.co_learner_run_totals(p_since timestamptz default null)
returns table (runs bigint, timeout bigint, blocked bigint, input_tokens bigint, output_tokens bigint)
language sql
stable
set search_path = ''
as $$
  select
    count(*),
    count(*) filter (where run.outcome = 'timeout'),
    count(*) filter (where run.outcome = 'blocked'),
    coalesce(sum(run.input_tokens), 0),
    coalesce(sum(run.output_tokens), 0)
  from public.co_learner_runs as run
  where p_since is null or run.started_at >= p_since;
$$;

revoke all on function public.co_learner_run_totals(timestamptz) from public, anon, authenticated;
grant execute on function public.co_learner_run_totals(timestamptz) to service_role;
