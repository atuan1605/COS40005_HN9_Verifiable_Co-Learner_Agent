# Agent Responsibility Separation

**Status:** Proposed design brief | **Dependencies:** None — foundation

## Objective

Establish enforceable domain boundaries and shared contracts without introducing new features.

## Scope and requirements

Audit the current call graph, model invocations, prompts, service ownership and data access. Co-Learner owns student analysis; Teacher owns teaching and research; VerifyShield owns final output validation. Teacher consumes bounded learning context rather than duplicating raw-evidence analysis. Co-Learner must not select moves, create hints, research documents or speak to students. Ownership means authorized services, not unrestricted agent database permissions. Define versioned Learning Context Package, proposed teaching response/action contract, read/write permissions, freshness, fallback and compatibility.

| Capability | Co-Learner | Teacher | VerifyShield |
|---|---|---|---|
| Editor observation and learning events | Own | No independent analysis | No |
| Behaviour, misconceptions, weak spots | Own | Consume context | Validate student-facing claims |
| Learning patterns and BKT/mastery | Own domain responsibility | Read | No mastery updates |
| Student Learning State | Maintain via authorized services | Read | Read evidence needed for validation |
| Intervention recommendation | Recommend | Decide whether/how to teach | Validate proposed response/action |
| Course material research, retrieval and query rewriting | No | Own | Validate grounding/citations |
| Standard RAG and Agentic RAG | No | Own | No research orchestration |
| Teaching move, hint and explanation | No | Propose/generate | Validate |
| Learning plan creation/update | Supply student findings | Propose pedagogical changes | Validate before authorized execution |
| Student-facing communication | No | Generate | Release only approved output |

Ownership means a domain boundary, not unrestricted agent/database permissions. Deterministic algorithms and authorized services should perform state mutations. Teacher should not rerun Co-Learner analysis on raw editor history or submissions; it still receives the student's current question, permitted module content, conversation context and bounded relevant evidence summaries. VerifyShield needs independently resolvable evidence and policies to validate claims, not merely Teacher's assertions.

## Out of scope

RAG migration, final-gate implementation, new state storage, editor observation, Agentic RAG and AWS changes are separate specs.

## Acceptance evidence and decisions

Demonstrate independent Co-Learner processing; verify Teacher no longer repeats student analysis on the target path; document real interfaces and migration adapters; test role and course/student boundaries. Decide how to transition existing call sites without breaking the current flow.

## Design and implementation rules

- This is a proposed design brief for `/grill-with-doc`, not an approved specification. Inspect actual code, tests, ADRs, glossary, schemas, migrations and repository instructions; cite paths and symbols. Distinguish verified current behaviour from proposals.
- Reuse first, extend second, create last. Preserve existing student/course isolation, verified sandbox evidence, audit integrity, teaching rules and required documentation unless a change is explicitly approved. No unrelated refactoring.
- Confirm dependencies, test seams, acceptance criteria, rollout and rollback. Ask focused questions only for unresolved decisions. Treat examples, thresholds and names as proposals.
- Do not write production code, change databases/infrastructure, modify Jira/GitHub issues, commit, push or deploy. Wait for explicit approval before `/to-spec`, then `/to-ticket`, and separate implementation authorization.

## Copyable Cursor prompt

```text
/grill-with-doc

Read `colearner-specs/01-agent-responsibility-separation.md` and `colearner-specs/00-index.md`. Audit the existing implementation and grill me only on **Agent Responsibility Separation**. Confirm dependencies and existing reusable components, identify conflicts with approved specs and repo rules, and resolve the open decisions needed to produce a focused spec. Use the scope, exclusions and acceptance evidence in this brief as the discussion basis. Do not expand into other specs. Do not implement, modify issues, commit, push or deploy. Wait for my approval before `/to-spec`.
```
