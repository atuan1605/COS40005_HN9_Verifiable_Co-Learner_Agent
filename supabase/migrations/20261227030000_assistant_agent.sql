-- The Assistant (Spec 15, ADR 0030): its own model name in per-agent mode, and its cost and
-- failures per day. No lecturer and no content are kept. Only the server may reach either.

-- 1. The Assistant's model name. Null in shared mode, and in per-agent mode while it is blank,
-- which uses the Teacher's name.
alter table public.model_settings
  add column assistant_model_name text,
  add constraint model_settings_assistant_name check (
    assistant_model_name is null
    or (model_mode = 'perAgent' and assistant_model_name ~ '[^[:space:]]')
  );

-- 2. One row per calendar day in Vietnam, as the daily allowances count days.
create table public.assistant_usage (
  day date primary key,
  calls integer not null,
  failures integer not null,
  input_tokens bigint not null,
  output_tokens bigint not null
);

alter table public.assistant_usage enable row level security;

revoke all on table public.assistant_usage from public, anon, authenticated, service_role;
grant select, insert, update on table public.assistant_usage to service_role;

-- Adds one model call to today's row in one statement, so two calls at once are both counted.
create function public.record_assistant_usage(p_failed boolean, p_input_tokens bigint, p_output_tokens bigint)
returns void
language sql
set search_path = ''
as $$
  insert into public.assistant_usage as usage (day, calls, failures, input_tokens, output_tokens)
  values ((now() at time zone 'Asia/Ho_Chi_Minh')::date, 1, p_failed::integer, p_input_tokens, p_output_tokens)
  on conflict (day) do update set
    calls = usage.calls + 1,
    failures = usage.failures + excluded.failures,
    input_tokens = usage.input_tokens + excluded.input_tokens,
    output_tokens = usage.output_tokens + excluded.output_tokens;
$$;

-- The administrator's Assistant cost, over every day from the one holding p_since, or over every
-- day when it is null.
create function public.assistant_usage_totals(p_since timestamptz default null)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'calls', coalesce(sum(usage.calls), 0),
    'failures', coalesce(sum(usage.failures), 0),
    'inputTokens', coalesce(sum(usage.input_tokens), 0),
    'outputTokens', coalesce(sum(usage.output_tokens), 0)
  )
  from public.assistant_usage as usage
  where p_since is null or usage.day >= (p_since at time zone 'Asia/Ho_Chi_Minh')::date;
$$;

revoke all on function public.record_assistant_usage(boolean, bigint, bigint) from public, anon, authenticated;
grant execute on function public.record_assistant_usage(boolean, bigint, bigint) to service_role;
revoke all on function public.assistant_usage_totals(timestamptz) from public, anon, authenticated;
grant execute on function public.assistant_usage_totals(timestamptz) to service_role;
