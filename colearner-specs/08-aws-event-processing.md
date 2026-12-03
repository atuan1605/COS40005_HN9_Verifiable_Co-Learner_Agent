# AWS Asynchronous Co-Learner & Scalability

**Status:** Proposed design brief | **Dependencies:** 04, 05, 06; stable contracts from 01/03

## Objective

Separate learning-event processing from interactive teaching with scalable, reliable infrastructure.

## Scope and requirements

### Asynchronous learning path

```text
Student workspace -> authorized Nuxt event API -> AWS SQS
  -> Co-Learner Lambda worker -> Supabase Learning State
  -> eligible intervention recommendation
```

### Interactive teaching path

```text
Student question or eligible intervention
  -> Teacher reads appropriate current Learning Context
  -> Direct / Standard RAG / Agentic RAG
  -> proposed response/action -> VerifyShield -> approved output/action
```

- Establish domain boundaries first; introduce or adapt SQS/Lambda after the business flow is stable. Inspect and reuse any existing infrastructure rather than assuming it is absent.
- Support idempotency, duplicate delivery, event version/order handling, retries and dead-letter handling. Never update mastery twice for the same verified result.
- Ensure concurrent workers cannot overwrite newer student state. Discard stale snapshots and re-check intervention eligibility before delivering a proactive message (especially after a new question, exercise change, or successful submission).
- Apply queue/backpressure and per-student rate limits to control model cost. Prefer small event envelopes and avoid durable raw editor snapshots in queues/logs unless an explicitly approved privacy design requires them.
- Do not make Teacher wait for the entire queue. Define freshness requirements and a bounded wait/fallback for teaching requests needing newly verified evidence.
- Retain the existing LLM provider and stack where feasible (DeepSeek, Nuxt/TypeScript, Supabase, AWS). Bedrock or a new orchestration framework is not required for Agentic RAG; verify actual provider/tool capabilities and deployment constraints during grilling.
- Prove scalability with load tests and measurements, not simply by using AWS services.

## Out of scope

Do not move Teacher to Bedrock, rebuild existing sandbox, or migrate databases as an incidental part of this spec. Check current deployment constraints and reuse existing AWS infrastructure.

## Acceptance evidence and decisions

Test duplicate/out-of-order delivery, stale state, concurrent writes, retry/DLQ, backpressure, isolation and intervention deduplication. Teacher does not wait for unrelated queued work. Measure concurrent load, queue age/depth, worker throughput, response latency and cost.

## Design and implementation rules

- This is a proposed design brief for `/grill-with-doc`, not an approved specification. Inspect actual code, tests, ADRs, glossary, schemas, migrations and repository instructions; cite paths and symbols. Distinguish verified current behaviour from proposals.
- Reuse first, extend second, create last. Preserve existing student/course isolation, verified sandbox evidence, audit integrity, teaching rules and required documentation unless a change is explicitly approved. No unrelated refactoring.
- Confirm dependencies, test seams, acceptance criteria, rollout and rollback. Ask focused questions only for unresolved decisions. Treat examples, thresholds and names as proposals.
- Do not write production code, change databases/infrastructure, modify Jira/GitHub issues, commit, push or deploy. Wait for explicit approval before `/to-spec`, then `/to-ticket`, and separate implementation authorization.

## Copyable Cursor prompt

```text
/grill-with-doc

Read `colearner-specs/08-aws-event-processing.md` and `colearner-specs/00-index.md`. Audit the existing implementation and grill me only on **AWS Asynchronous Co-Learner & Scalability**. Confirm dependencies and existing reusable components, identify conflicts with approved specs and repo rules, and resolve the open decisions needed to produce a focused spec. Use the scope, exclusions and acceptance evidence in this brief as the discussion basis. Do not expand into other specs. Do not implement, modify issues, commit, push or deploy. Wait for my approval before `/to-spec`.
```
