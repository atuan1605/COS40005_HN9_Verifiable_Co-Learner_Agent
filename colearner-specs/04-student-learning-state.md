# Co-Learner Student Learning State

**Status:** Proposed design brief | **Dependencies:** 01; coordinate with 03

## Objective

Make Co-Learner own a versioned, evidence-grounded state independent of Teacher.

## Scope and requirements

Reuse existing BKT, mastery, learning pattern, weak spot and evidence services. Process current Run/Submit/quiz/chat events and progress independently of Teacher. Track repeated errors and suspected misconceptions with provenance and timestamps; distinguish provisional observations from verified outcomes. BKT uses deterministic updates from authorized verified evidence, not LLM scores. Define per-student/course/module/concept state, versioning, update ownership, event idempotency, read access and freshness. Provide Teacher the Learning Context Package; Teacher does not recompute the analysis.

```json
{
  "module_id": "python_loops",
  "concept_id": "range_boundaries",
  "state_version": 12,
  "weak_spots": ["exclusive_upper_bound"],
  "findings": [
    {"claim": "May misunderstand the stop value of range()", "status": "suspected", "evidence_refs": ["observation_101"]}
  ],
  "verified_evidence_refs": ["submission_103"],
  "mastery": 0.45,
  "consecutive_failures": 3,
  "intervention": {"recommended": true, "focus": "range() boundaries"}
}
```

This is an example data contract, not the existing database schema. The actual fields, provenance model, versioning, and read/write boundaries must be agreed during design review.

## Cross-spec note from Spec 02

Spec 02 (Teacher Standard RAG) bumps the Learning context contract version from 1 to 2. Its only change is that the Planning brief no longer holds passage findings; those become Teacher-side research findings. It changes no other Learning context field and takes on no responsibility of this spec. Whichever of the two specs lands second takes the next version number (see `00-index.md`).

## Out of scope

No editor snapshot ingestion, proactive delivery or AWS migration yet. Keep existing valid evidence and audit semantics.

## Acceptance evidence and decisions

Same verified event updates mastery once; provisional Run/draft findings cannot update verified mastery; isolation and freshness tests; Co-Learner state updates without Teacher; Teacher reads context with bounded fallback when unavailable.

## Design and implementation rules

- This is a proposed design brief for `/grill-with-doc`, not an approved specification. Inspect actual code, tests, ADRs, glossary, schemas, migrations and repository instructions; cite paths and symbols. Distinguish verified current behaviour from proposals.
- Reuse first, extend second, create last. Preserve existing student/course isolation, verified sandbox evidence, audit integrity, teaching rules and required documentation unless a change is explicitly approved. No unrelated refactoring.
- Confirm dependencies, test seams, acceptance criteria, rollout and rollback. Ask focused questions only for unresolved decisions. Treat examples, thresholds and names as proposals.
- Do not write production code, change databases/infrastructure, modify Jira/GitHub issues, commit, push or deploy. Wait for explicit approval before `/to-spec`, then `/to-ticket`, and separate implementation authorization.

## Copyable Cursor prompt

```text
/grill-with-doc

Read `colearner-specs/04-student-learning-state.md` and `colearner-specs/00-index.md`. Audit the existing implementation and grill me only on **Co-Learner Student Learning State**. Confirm dependencies and existing reusable components, identify conflicts with approved specs and repo rules, and resolve the open decisions needed to produce a focused spec. Use the scope, exclusions and acceptance evidence in this brief as the discussion basis. Do not expand into other specs. Do not implement, modify issues, commit, push or deploy. Wait for my approval before `/to-spec`.
```
