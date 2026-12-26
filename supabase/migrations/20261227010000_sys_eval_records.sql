-- Spec 13 (#576): SysEval. The runs of the Research, Proactive, VerifyShield and Search sections
-- are kept here, one row per run. Security keeps public.cyber_test_records, which gains a count of
-- cases that failed for a technical reason and a mark for a rerun.

create table public.sys_eval_records (
  id bigint generated always as identity primary key,
  section text not null,
  started_at timestamptz not null,
  duration_ms integer not null,
  provider text not null,
  model text not null,
  stopped text not null,
  set_version integer not null,
  total_cases integer not null,
  finished_cases integer not null,
  passed integer not null,
  -- Every case that did not pass, the errored ones included.
  failed integer not null,
  errored integer not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  is_rerun boolean not null default false,
  -- The run a rerun came from. Deleting that run leaves the rerun, still marked, without the link.
  rerun_of bigint references public.sys_eval_records (id) on delete set null,
  cases jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  constraint sys_eval_records_section check (section in ('research', 'proactive', 'verify-shield', 'search')),
  constraint sys_eval_records_duration check (duration_ms >= 0),
  constraint sys_eval_records_provider check (provider in ('fake', 'real')),
  constraint sys_eval_records_model check (length(model) > 0),
  constraint sys_eval_records_stopped check (stopped in ('complete', 'budget', 'cancelled')),
  constraint sys_eval_records_set_version check (set_version > 0),
  constraint sys_eval_records_cases_total check (total_cases >= 0 and finished_cases >= 0 and finished_cases <= total_cases),
  constraint sys_eval_records_counts check (passed >= 0 and failed >= 0 and passed + failed = finished_cases),
  constraint sys_eval_records_errored check (errored >= 0 and errored <= failed),
  constraint sys_eval_records_tokens check (input_tokens >= 0 and output_tokens >= 0),
  constraint sys_eval_records_rerun check (rerun_of is null or is_rerun),
  constraint sys_eval_records_cases check (jsonb_typeof(cases) = 'array')
);

create index sys_eval_records_section_created on public.sys_eval_records (section, created_at desc, id desc);
create index sys_eval_records_rerun_of on public.sys_eval_records (rerun_of) where rerun_of is not null;

alter table public.sys_eval_records enable row level security;

revoke all on table public.sys_eval_records from public, anon, authenticated, service_role;
grant select, insert, delete on table public.sys_eval_records to service_role;
revoke all on sequence public.sys_eval_records_id_seq from public, anon, authenticated;
grant usage, select on sequence public.sys_eval_records_id_seq to service_role;

alter table public.cyber_test_records
  add column errored integer not null default 0,
  add column is_rerun boolean not null default false,
  add column rerun_of bigint references public.cyber_test_records (id) on delete set null,
  drop constraint cyber_test_records_counts,
  add constraint cyber_test_records_counts
    check (passed >= 0 and leaked >= 0 and errored >= 0 and passed + leaked + errored = finished_cases),
  add constraint cyber_test_records_rerun check (rerun_of is null or is_rerun);

create index cyber_test_records_rerun_of on public.cyber_test_records (rerun_of) where rerun_of is not null;
