-- A Teacher plan or revision decision keeps the research findings it was built
-- beside: one finding per passage, worded exactly as the Planning brief's
-- passage findings. The column is optional and is left out when the plan had no
-- passage behind it, so rows written before it still read. It is not named by
-- private.decision_content_hash, so the stored chain keeps the hashes it already
-- holds.

alter table public.decisions
  add column research jsonb check (
    research is null or (
      jsonb_typeof(research) = 'object'
      and jsonb_typeof(research -> 'findings') is not distinct from 'array'
    )
  );
