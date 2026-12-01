alter table public.co_learner_runs
  add column question_id text,
  alter column exercise_id drop not null,
  drop constraint co_learner_runs_source_check,
  add constraint co_learner_runs_source_target check (
    (source in ('submission', 'run') and exercise_id is not null and question_id is null)
    or (source = 'quiz_answer' and exercise_id is null and question_id is not null)
  );

alter table public.mistake_records
  add column question_id text,
  alter column exercise_id drop not null,
  drop constraint mistake_records_source_check,
  add constraint mistake_records_source_target check (
    (source in ('submission', 'run') and exercise_id is not null and question_id is null)
    or (source = 'quiz_answer' and exercise_id is null and question_id is not null)
  );

-- Keep the same server-only, atomic insert path for every diagnostic source.
create or replace function private.record_checked_mistakes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.source = 'submission' then
    if not exists (
      select 1 from public.submissions as evidence
      where evidence.id = new.evidence_ref::uuid
        and evidence.student_id = new.student_id
        and evidence.course_id = new.course_id
        and evidence.module_id = new.module_id
        and evidence.exercise_id = new.exercise_id
        and evidence.outcome = 'failed'
    ) then
      raise check_violation using message = 'Analysis requires a checked submission in this course and exercise.';
    end if;
  elsif not exists (
    select 1 from public.activity_log as evidence
    where evidence.student_id = new.student_id
      and evidence.course_id = new.course_id
      and evidence.event_type in ('run_finished', 'quiz_answered')
      and evidence.payload->>'eventId' = new.evidence_ref
      and evidence.payload->>'moduleId' = new.module_id
      and (
        (new.source = 'run' and evidence.event_type = 'run_finished'
          and evidence.payload->>'exerciseId' = new.exercise_id
          and evidence.payload->>'outcome' in ('error', 'failed'))
        or (new.source = 'quiz_answer' and evidence.event_type = 'quiz_answered'
          and evidence.payload->>'questionId' = new.question_id
          and evidence.payload->'correct' = 'false'::jsonb
          and evidence.payload->'choice' in ('0'::jsonb, '1'::jsonb, '2'::jsonb, '3'::jsonb))
      )
  ) then
    raise check_violation using message = 'Analysis requires a failed activity event on this student and target.';
  end if;

  if new.checked_analysis is not null then
    if jsonb_typeof(new.checked_analysis->'mistakes') is distinct from 'array'
      or jsonb_array_length(new.checked_analysis->'mistakes') not between 1 and 3 then
      raise check_violation using message = 'A checked analysis requires one to three observations.';
    end if;
    if exists (
      select 1 from jsonb_array_elements(new.checked_analysis->'mistakes') as mistake
      where (mistake->>'evidenceRef') is distinct from new.evidence_ref
    ) then
      raise check_violation using message = 'Each observation must refer to the checked evidence.';
    end if;

    insert into public.mistake_records (
      turn_id, student_id, course_id, module_id, exercise_id, question_id, source, evidence_ref, error_kind, observation, confidence
    )
    select new.turn_id, new.student_id, new.course_id, new.module_id, new.exercise_id, new.question_id, new.source,
      new.evidence_ref, mistake->>'errorKind', mistake->>'observation', mistake->>'confidence'
    from jsonb_array_elements(new.checked_analysis->'mistakes') as mistake;
  end if;
  return new;
end;
$$;
