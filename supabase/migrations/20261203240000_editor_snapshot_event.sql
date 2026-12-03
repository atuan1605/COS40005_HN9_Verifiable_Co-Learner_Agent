-- An Editor snapshot is recorded as its own activity event (ADR 0022). The
-- payload holds the exercise and a code hash, never the code. One hash is
-- recorded once per student, course and exercise.

alter table public.activity_log drop constraint activity_log_event_type;

alter table public.activity_log add constraint activity_log_event_type check (event_type in (
  'signed_in',
  'module_opened',
  'mode_switched',
  'layout_switched',
  'code_run',
  'run_finished',
  'pasted',
  'went_idle',
  'returned',
  'submitted',
  'quiz_answered',
  'message_sent',
  'note_created',
  'note_changed',
  'note_linked',
  'note_unlinked',
  'note_deleted',
  'mindmap_moved',
  'profile_changed',
  'approach_written',
  'plan_agreed',
  'idle_check_in',
  'editor_snapshot'
));

create unique index activity_log_editor_snapshot_unique
  on public.activity_log (student_id, course_id, event_type, (payload ->> 'exerciseId'), (payload ->> 'hash'))
  where event_type = 'editor_snapshot';
