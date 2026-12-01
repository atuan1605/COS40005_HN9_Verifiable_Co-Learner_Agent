-- The fake provider is retired: the server only calls a real model. A saved fake choice is removed,
-- so the environment's real model answers until the administrator saves one.
delete from public.model_settings where provider = 'fake';

alter table public.model_settings drop constraint model_settings_provider;
alter table public.model_settings add constraint model_settings_provider check (provider = 'real');
