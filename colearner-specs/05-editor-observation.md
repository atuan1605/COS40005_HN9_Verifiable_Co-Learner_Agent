# Privacy-Preserving Editor Observation

**Status:** Proposed design brief | **Dependencies:** 04

## Objective

Allow Co-Learner to observe meaningful changes while a student is coding.

## Scope and requirements

Collect meaningful editor snapshots after typing pauses, not raw keystrokes. Skip unchanged/stale snapshots; use deterministic analysis first and selective LLM calls for meaningful diagnosis. Provisional observations may suggest misconceptions but are not grading evidence or verified mastery. Notify students and obtain appropriate permission before sending snapshots. Agree on opt-out, payload minimization, retention/deletion, session/course ownership, log redaction, and untrusted-code handling. Do not store raw draft/code in analytics or traces by default. No LLM per keystroke.

Proposed starting settings: debounce 5 seconds; normal snapshot analysis at most once per 30 seconds; unchanged snapshots skipped. Confirm these and payload size, expiry, throttling, and how immediate verified events are prioritized.

## Out of scope

Do not introduce proactive messages in this spec; Spec 06 handles intervention eligibility and delivery. AWS transport changes are Spec 08.

## Acceptance evidence and decisions

While typing, meaningful snapshots reach Co-Learner independently of Teacher; unchanged/old events are skipped; opt-out prevents collection; no raw keystrokes or default durable draft logging; drafts never update verified mastery; measure model-call frequency.

## Design and implementation rules

- This is a proposed design brief for `/grill-with-doc`, not an approved specification. Inspect actual code, tests, ADRs, glossary, schemas, migrations and repository instructions; cite paths and symbols. Distinguish verified current behaviour from proposals.
- Reuse first, extend second, create last. Preserve existing student/course isolation, verified sandbox evidence, audit integrity, teaching rules and required documentation unless a change is explicitly approved. No unrelated refactoring.
- Confirm dependencies, test seams, acceptance criteria, rollout and rollback. Ask focused questions only for unresolved decisions. Treat examples, thresholds and names as proposals.
- Do not write production code, change databases/infrastructure, modify Jira/GitHub issues, commit, push or deploy. Wait for explicit approval before `/to-spec`, then `/to-ticket`, and separate implementation authorization.

## Copyable Cursor prompt

```text
/grill-with-doc

Read `colearner-specs/05-editor-observation.md` and `colearner-specs/00-index.md`. Audit the existing implementation and grill me only on **Privacy-Preserving Editor Observation**. Confirm dependencies and existing reusable components, identify conflicts with approved specs and repo rules, and resolve the open decisions needed to produce a focused spec. Use the scope, exclusions and acceptance evidence in this brief as the discussion basis. Do not expand into other specs. Do not implement, modify issues, commit, push or deploy. Wait for my approval before `/to-spec`.
```
