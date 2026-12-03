# Evaluation, Regression & Project B Evidence

**Status:** Proposed design brief | **Dependencies:** All applicable preceding specs; define baseline before changes

## Objective

Measure whether redesigned architecture improves quality and scalability without sacrificing safety.

## Scope and requirements

| Area | Evidence to collect |
|---|---|
| Separation | Co-Learner can process events without Teacher; Teacher consumes context, not duplicate raw-evidence analysis; research belongs to Teacher |
| Standard vs Agentic RAG | Compare on the same simple and multi-concept questions: retrieval relevance/coverage, supported citations, teaching quality, token use, p50/p95 latency |
| Genuine agency | Trace a case where the next research action changes according to retrieved evidence, and a case where sufficient evidence stops retrieval early |
| Proactive support | Compare observation-only and intervention cases; measure detection accuracy, false interventions and usefulness, not just number of messages |
| Evidence integrity | Drafts/browser Run do not alter verified mastery; duplicate verified events update state once; stale observations do not overwrite newer state; report whether the `brief`, `retrieval` and `research` decision payloads are hash-covered (an open item from Spec 02, see `00-index.md`) |
| VerifyShield | One logical final gate per proposed response; no unverified content/side effects; blocked, timeout, citation and leakage tests |
| Privacy/security | Cross-student/course access tests, opt-out, retention, locked-module and restricted-answer cases |
| Scalability | Concurrent student/event load, queue depth/age, worker throughput, retry/DLQ behaviour, response latency and cost |

Use the existing system as a baseline. Agree on workloads, success thresholds, test data and evaluation rubric before claiming improvement. No benchmark has been run for this proposal.

## Out of scope

No unrelated feature development; evaluation thresholds and workloads require approval. Capture baseline early, then repeat after relevant specs.

## Acceptance evidence and decisions

Use reproducible workloads, identical comparison cases and recorded configurations. Report actual measurements, regressions, uncertainty and limitations; demonstrate each responsibility boundary, genuine research agency, safety, evidence integrity, privacy and concurrent scalability.

## Design and implementation rules

- This is a proposed design brief for `/grill-with-doc`, not an approved specification. Inspect actual code, tests, ADRs, glossary, schemas, migrations and repository instructions; cite paths and symbols. Distinguish verified current behaviour from proposals.
- Reuse first, extend second, create last. Preserve existing student/course isolation, verified sandbox evidence, audit integrity, teaching rules and required documentation unless a change is explicitly approved. No unrelated refactoring.
- Confirm dependencies, test seams, acceptance criteria, rollout and rollback. Ask focused questions only for unresolved decisions. Treat examples, thresholds and names as proposals.
- Do not write production code, change databases/infrastructure, modify Jira/GitHub issues, commit, push or deploy. Wait for explicit approval before `/to-spec`, then `/to-ticket`, and separate implementation authorization.

## Copyable Cursor prompt

```text
/grill-with-doc

Read `colearner-specs/09-evaluation-regression.md` and `colearner-specs/00-index.md`. Audit the existing implementation and grill me only on **Evaluation, Regression & Project B Evidence**. Confirm dependencies and existing reusable components, identify conflicts with approved specs and repo rules, and resolve the open decisions needed to produce a focused spec. Use the scope, exclusions and acceptance evidence in this brief as the discussion basis. Do not expand into other specs. Do not implement, modify issues, commit, push or deploy. Wait for my approval before `/to-spec`.
```
