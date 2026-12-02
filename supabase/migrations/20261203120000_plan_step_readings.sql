-- A materials step can carry a reading: a passage of the Planning brief the
-- student is asked to read. The reading is optional, so every step stored
-- before it still passes. The step-shape check is replaced in place, so the
-- constraint on public.learning_plans keeps calling the same function.
create or replace function private.learning_plan_steps_valid(steps jsonb)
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
        or (
          step ? 'reading' and step -> 'reading' is not null and (
            jsonb_typeof(step -> 'reading') is distinct from 'object'
            or jsonb_typeof(step -> 'reading' -> 'passageId') is distinct from 'string'
          )
        )
    )
  end;
$$;

revoke all on function private.learning_plan_steps_valid(jsonb) from public, anon, authenticated;
grant execute on function private.learning_plan_steps_valid(jsonb) to service_role;
