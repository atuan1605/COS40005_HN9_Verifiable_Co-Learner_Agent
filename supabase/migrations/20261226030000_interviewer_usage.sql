-- InterOn (Spec 11, ADR 0027): the two reads the rest of the system makes of Interviews. Only the
-- server may call them.

-- Whether the Teacher is paused for a student: when their open Interview last heard from them, its
-- start or latest answer, or null with none open. A turn reads this and nothing else of it.
create function public.interview_open_since(p_course text, p_student uuid)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select greatest(sitting.started_at, (
    select max(turn.answered_at) from public.interview_turns as turn where turn.interview_id = sitting.id
  ))
  from public.interviews as sitting
  where sitting.course_id = p_course and sitting.student_id = p_student and sitting.ended_at is null;
$$;

-- The administrator's Interviewer cost, over every Interview that started at or after p_since, or
-- over every one when it is null. No student is read.
create function public.interviewer_usage_totals(p_since timestamptz default null)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'interviews', count(*),
    'inputTokens', coalesce(sum(sitting.input_tokens), 0),
    'outputTokens', coalesce(sum(sitting.output_tokens), 0)
  )
  from public.interviews as sitting
  where p_since is null or sitting.started_at >= p_since;
$$;

revoke all on function public.interview_open_since(text, uuid) from public, anon, authenticated;
grant execute on function public.interview_open_since(text, uuid) to service_role;
revoke all on function public.interviewer_usage_totals(timestamptz) from public, anon, authenticated;
grant execute on function public.interviewer_usage_totals(timestamptz) to service_role;
