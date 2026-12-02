-- Every plan step can say why it is there, and the Co-learner's Planning brief,
-- which a step's reason quotes, is kept beside the decision that wrote it. Both
-- additions are optional so rows written before them still read, and neither
-- column is named by private.decision_content_hash, so the stored chain keeps
-- the hashes it already holds.

-- 1. The brief the Co-learner wrote before a plan or a revision. Null on every
-- other decision.
alter table public.decisions
  add column brief jsonb check (
    brief is null or (
      jsonb_typeof(brief) = 'object'
      and jsonb_typeof(brief -> 'findings') is not distinct from 'array'
      and jsonb_typeof(brief -> 'records') is not distinct from 'array'
    )
  );

-- 2. A plan step's reason: the brief finding it names and the sentence the
-- student reads. The reason is optional, so a plan from before it, or a step
-- whose reason the VerifyShield dropped, still stores and still reads.
create function private.learning_plan_steps_valid(steps jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(steps) is distinct from 'array' then false
    else not exists (
      select 1
      from jsonb_array_elements(steps) as step
      where jsonb_typeof(step) is distinct from 'object'
        or jsonb_typeof(step -> 'kind') is distinct from 'string'
        or jsonb_typeof(step -> 'ref') is distinct from 'string'
        or (
          step ? 'reason' and step -> 'reason' is not null and (
            jsonb_typeof(step -> 'reason') is distinct from 'object'
            or jsonb_typeof(step -> 'reason' -> 'findingId') is distinct from 'string'
            or jsonb_typeof(step -> 'reason' -> 'text') is distinct from 'string'
          )
        )
    )
  end;
$$;

revoke all on function private.learning_plan_steps_valid(jsonb) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.learning_plan_steps_valid(jsonb) to service_role;

alter table public.learning_plans
  add constraint learning_plans_steps_shape check (private.learning_plan_steps_valid(steps));
