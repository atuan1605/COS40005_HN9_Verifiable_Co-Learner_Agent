alter table public.model_settings
  add column model_mode text not null default 'shared',
  add column teacher_model_name text,
  add column co_learner_model_name text,
  add constraint model_settings_mode_names check (
    (model_mode = 'shared' and teacher_model_name is null and co_learner_model_name is null)
    or (model_mode = 'perAgent' and provider = 'real'
      and teacher_model_name is not null and teacher_model_name ~ '[^[:space:]]'
      and co_learner_model_name is not null and co_learner_model_name ~ '[^[:space:]]')
  );
