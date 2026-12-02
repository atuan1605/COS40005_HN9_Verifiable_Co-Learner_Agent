-- The Co-learner retrieves supplementary passages for the Teacher. Each
-- retrieval is kept beside its decision, and a Teacher reply may carry the
-- reading suggestion the VerifyShield checked. Both columns are optional, so
-- rows written before them still read, and neither is named by
-- private.decision_content_hash, so the stored chain keeps its hashes.

-- 1. What a retrieval read: the classification, each round's query and
-- passages, the passages handed on and the verdict on the suggestion.
alter table public.decisions
  add column retrieval jsonb check (
    retrieval is null or (
      jsonb_typeof(retrieval) = 'object'
      and jsonb_typeof(retrieval -> 'classification') is not distinct from 'string'
      and jsonb_typeof(retrieval -> 'rounds') is not distinct from 'array'
      and jsonb_typeof(retrieval -> 'handed') is not distinct from 'array'
    )
  );

-- 2. The passage a Teacher reply suggests reading, shown as a card.
alter table public.messages
  add column reading_suggestion jsonb check (
    reading_suggestion is null or (
      jsonb_typeof(reading_suggestion) = 'object'
      and jsonb_typeof(reading_suggestion -> 'passageId') is not distinct from 'string'
      and jsonb_typeof(reading_suggestion -> 'documentTitle') is not distinct from 'string'
      and jsonb_typeof(reading_suggestion -> 'section') is not distinct from 'string'
    )
  );
