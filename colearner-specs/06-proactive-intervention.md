# Proactive Learning Intervention

**Status:** Proposed design brief | **Dependencies:** 03, 04, 05

## Objective

Enable timely recommendations and optional Teacher support without waiting for a student question.

## Scope and requirements

Co-Learner recommends support using state, repeated verified failures, suspected misconceptions and activity signals. Teacher decides whether/how to teach, including silence, and chooses move/hint according to existing policy. VerifyShield validates a complete response/action once before delivery. Inactivity alone is not proof a student is stuck. Respect student preference and exercise/module/session scope. Re-check eligibility and state version immediately before delivery; suppress duplicate, stale or disruptive interventions (e.g. after a successful submission, new question or exercise change). Preserve student choice and learning-plan consent rules.

Proposed defaults: three consecutive failures; inactivity three minutes; cooldown two minutes. Agree on what qualifies as a failure, when counters reset, delivery UX, cooldown/deduplication, and whether hints can be proactively displayed under current policy.

## Out of scope

No new RAG orchestration or AWS queues in this spec. Do not let Co-Learner generate teaching content.

## Acceptance evidence and decisions

Test recommended and suppressed cases, cooldown, opt-out, stale eligibility and no duplicate messages. Teacher can choose silence. All delivered responses pass final gate. Measure false interventions and usefulness.

## Design and implementation rules

- This is a proposed design brief for `/grill-with-doc`, not an approved specification. Inspect actual code, tests, ADRs, glossary, schemas, migrations and repository instructions; cite paths and symbols. Distinguish verified current behaviour from proposals.
- Reuse first, extend second, create last. Preserve existing student/course isolation, verified sandbox evidence, audit integrity, teaching rules and required documentation unless a change is explicitly approved. No unrelated refactoring.
- Confirm dependencies, test seams, acceptance criteria, rollout and rollback. Ask focused questions only for unresolved decisions. Treat examples, thresholds and names as proposals.
- Do not write production code, change databases/infrastructure, modify Jira/GitHub issues, commit, push or deploy. Wait for explicit approval before `/to-spec`, then `/to-ticket`, and separate implementation authorization.

## Copyable Cursor prompt

```text
/grill-with-doc

Read `colearner-specs/06-proactive-intervention.md` and `colearner-specs/00-index.md`. Audit the existing implementation and grill me only on **Proactive Learning Intervention**. Confirm dependencies and existing reusable components, identify conflicts with approved specs and repo rules, and resolve the open decisions needed to produce a focused spec. Use the scope, exclusions and acceptance evidence in this brief as the discussion basis. Do not expand into other specs. Do not implement, modify issues, commit, push or deploy. Wait for my approval before `/to-spec`.
```
