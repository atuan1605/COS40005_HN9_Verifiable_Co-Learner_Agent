-- The administrator's Asynchronous Co-learner switch (ADR 0025). Off by default: Co-learner
-- analysis runs in the Teacher's turn until an administrator turns the queue on.
create table public.async_co_learner_settings (
  id integer primary key default 1,
  enabled boolean not null default false,
  constraint async_co_learner_settings_singleton check (id = 1)
);

alter table public.async_co_learner_settings enable row level security;

grant all on table public.async_co_learner_settings to service_role;
