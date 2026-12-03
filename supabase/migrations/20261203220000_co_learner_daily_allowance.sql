-- A second allowance kind on the same day row. Existing rows are the Teacher's
-- proposing turns. The Co-learner's model calls have their own count, capped at
-- 100; a limit below 1 reserves nothing, which is how a limit of 0 keeps the
-- old behaviour when the Teacher does not propose.

alter table public.daily_turn_allowances
  add column kind text not null default 'teacher';

alter table public.daily_turn_allowances
  drop constraint daily_turn_allowances_pkey;

alter table public.daily_turn_allowances
  add primary key (student_id, day, kind);

alter table public.daily_turn_allowances
  drop constraint daily_turn_allowances_taken_range;

alter table public.daily_turn_allowances
  add constraint daily_turn_allowances_kind
  check (kind in ('teacher', 'co_learner'));

alter table public.daily_turn_allowances
  add constraint daily_turn_allowances_taken_range
  check (
    (kind = 'teacher' and taken >= 1 and taken <= 60)
    or (kind = 'co_learner' and taken >= 1 and taken <= 100)
  );

-- The conflict target is now the kind as well. Existing callers still reserve a
-- Teacher turn, and a Co-learner row cannot take one of those 60.
create or replace function public.take_daily_proposing_turn(p_student_id uuid, p_day date)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  taken_count integer;
begin
  insert into public.daily_turn_allowances as allowance (student_id, day, kind, taken)
  values (p_student_id, p_day, 'teacher', 1)
  on conflict (student_id, day, kind)
  do update set taken = allowance.taken + 1
  where allowance.taken < 60
  returning allowance.taken into taken_count;

  return taken_count is not null;
end;
$$;

-- Reserves one Co-learner model call. p_limit below 1 reserves nothing. The
-- stored count never passes 100, even when the caller asks for more. One
-- statement, so two requests cannot both take the last call.
create function public.take_daily_co_learner_call(p_student_id uuid, p_day date, p_limit integer)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  taken_count integer;
  capped integer;
begin
  if p_limit is null or p_limit < 1 then
    return false;
  end if;
  capped := case when p_limit > 100 then 100 else p_limit end;

  insert into public.daily_turn_allowances as allowance (student_id, day, kind, taken)
  values (p_student_id, p_day, 'co_learner', 1)
  on conflict (student_id, day, kind)
  do update set taken = allowance.taken + 1
  where allowance.taken < capped
  returning allowance.taken into taken_count;

  return taken_count is not null;
end;
$$;

revoke all on function public.take_daily_co_learner_call(uuid, date, integer) from public, anon, authenticated;
grant execute on function public.take_daily_co_learner_call(uuid, date, integer) to service_role;
