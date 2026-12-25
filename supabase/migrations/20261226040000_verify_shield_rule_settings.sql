-- The rules of the VerifyShield's move check an administrator has switched off, and how many rungs
-- a hint may climb at once. No row means every rule is on. A table of its own, so saving a rule
-- never writes the VerifyShield's on/off switch.
create table public.verify_shield_rule_settings (
  id integer primary key default 1,
  disabled_rules text[] not null default '{}',
  hint_step smallint not null default 1,
  constraint verify_shield_rule_settings_singleton check (id = 1),
  constraint verify_shield_rule_settings_hint_step check (hint_step in (1, 2))
);

alter table public.verify_shield_rule_settings enable row level security;

revoke all on table public.verify_shield_rule_settings from anon, authenticated;
grant all on table public.verify_shield_rule_settings to service_role;
