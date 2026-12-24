# Component: learning pattern

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

`web/server/learning-pattern/index.ts`, the student's learning pattern: where their work says they
struggle and how they study. The single entry point `learningPattern(records)` is a pure function of
the student's records in one course: evidence, submissions, every quiz
answer, checked student-message analysis, the activity log, the decision log, and the course's exercises. The
same records always give the same pattern. It is computed when needed, never stored, and it never
writes anything and never moves mastery or an unlock. Part of [server/00-overview.md](00-overview.md).

Legend: solid = runtime import, dashed = type-only import. Blue = this component, grey = other components.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  turn["<b>turn</b>"]:::near
  decisionLog["<b>storage/decision-log.ts</b>"]:::near
  supabaseDecisionLog["<b>storage/supabase-decision-log.ts</b>"]:::near
  analysisStore["<b>storage/mistake-analysis-store.ts</b>"]:::near
  coLearner["<b>co-learner/learning-context.ts</b>"]:::near

  gather["<b>learning-pattern/gather.ts</b><br/>gatherLearningPattern,<br/>gatherLearningRecords"]:::comp
  pattern["<b>learning-pattern/index.ts</b><br/>learningPattern,<br/>LearningPattern"]:::comp

  turn -->|"gatherLearningPattern"| gather
  coLearner -->|"gatherLearningRecords"| gather
  gather -->|"learningPattern"| pattern
  gather -->|"readCheckedChat"| analysisStore
  coLearner -.->|"type: LearningPattern"| pattern
  decisionLog -.->|"type: LearningPattern"| pattern
  supabaseDecisionLog -.->|"type: LearningPattern"| pattern
```

## What it reports

Runs and quiz practice requests carry event ids. Submission and evidence rows share a submission attempt id so a replay reuses the checked result. The calculation skips duplicate stored identities. New Runs identify their module directly. Older Run activity can be assigned to a module when the exercise uniquely identifies it in the course.

| Part | Shape | Read from |
|---|---|---|
| Weak spots | Module id, unresolved mistakes, the exercise or question targets still carrying one, last seen | Failed Runs, failed Submissions, wrong Quiz answers and checked student-message analysis. A passing Submission or right Quiz answer clears earlier mistakes on its target. |
| Recurring errors | Error kind, count | `run_finished` events (the error name, else the outcome) and failed submissions |
| Attempts to pass | Exercise id, attempts, passed? | Submission evidence rows up to the first pass; rows after it are practice, not attempts |
| Hint rungs used | Module id, the rungs climbed | The decision log's ruled moves matching `hint_level_N`, per decision's turn module |
| Time on materials | Module id, seconds | `module_opened` starts a stretch on that module's materials, `mode_switched` away from materials or another `module_opened` ends it; a stretch back to materials belongs to the open module. The last stretch ends at the last event, so no clock is read |

### Unresolved mistakes

Failed Runs, failed Submissions, wrong Quiz answers and messages with checked mistakes each count
once on their exercise or question. A passing Submission or right Quiz answer clears earlier mistakes
on the same target. The Quiz ledger keeps the first answer. A practice answer appends `quiz_answered` activity with
`repeat: true` and a stable event id. A retry of the first-answer request reuses its ledger row. The
first answer's activity row contributes no additional count. A checked student message counts once by
message id, even when several observations describe it. The original message time determines whether a
later passing Submission has already cleared it. Error kind and age have no weight.

Mistakes are tallied per target over time (a pass resets the target's count), then summed per module.
A module with **two or more** unresolved mistakes is a weak spot. Weak spots are sorted by count
descending then module id. Targets within a spot are sorted by kind then id. A Run supplies its module
and exercise ids. For old Run rows with just an exercise id, the calculation uses it if the course
lists it in a single module.

Every list is sorted (count descending then id, or id ascending), so the output is deterministic
however the input rows were ordered. Equal timestamps use the source and target order, then activity
sequence where present. A remaining tie puts a mistake before its resolution.

`weakSpotFailures(records)` reads the same tally and lists each unresolved failure behind a weak spot, oldest
first, tagged with its provenance: `verified` for a failed Submission or wrong Quiz answer, `provisional` for a
failed Run or a checked student message. A spot's failures always number its count. The tag is information for
the Co-learner's Learning context only; it changes no count and never moves mastery.

`gather.ts` (`gatherLearningPattern`) reads the stores and the course's exercises, and calls
`learningPattern`; the turn and the staff review both use it, so both show the same pattern.
`gatherLearningRecords` returns the same records unreduced, with the whole activity log beside the course's (`StudentRecords`), so the Co-learner and the turn derive the pattern and the
weak-spot failures from one read.

Two of its rules are exported on their own for the staff review's Knowledge Tracing, which splits a
module's activity at the evidence steps rather than summing it: `hintRung(ruledMove)` (the rung a ruled
move is, or null) and `materialsStretches(activity)` (each stretch on a module's materials, from and to,
by the rule above), over `MaterialsActivity` events. The pattern's own totals are built from the same
two, so the two views never count differently.

## How the turn uses it

- The Teacher's context carries the whole pattern; the Teacher's propose prompt has a `Learning
  pattern` section naming each weak spot (module, unresolved count, last seen, and the exercise or
  question each sits on), the recurring errors, the attempts per exercise,
  the hint rungs per module and the seconds on materials per module. That section is shared with the
  plan prompt and the render prompt. The propose prompt alone then names each weak-spot failure's
  provenance, from `weakSpotFailures`, outside that section.
- The VerifyShield's snapshot carries whether the placed module is a weak spot (`moduleWeakSpot`), so
  a plan may review that module's mistakes.
- The plan reads the same weak spots: while the module is a weak spot and the plan's latest revision
  does not review it, `planProgress` raises the `repeated_mistakes` trigger, and a `review_mistakes`
  step counts done only once the module is no longer a weak spot. See
  [learning plan](17-learning-plan.md).
- Every decision the turn records carries the turn's module id and the pattern snapshot the Teacher
  saw (`module_id` and `learning_pattern` on `decisions`), for audit against the hash chain. A
  snapshot recorded before [ADR 0015](../../../adr/learning-record.md#0015-a-mistake-is-a-mistake-and-the-misconception-library-is-retired)
  also lists misconception sightings; it is still read, without them.
- The student sees the weak spots, in plain words: for each weak spot, the module's name, the count
  of unresolved mistakes and the title or prompt of each exercise or question they sit on, on the
  state as `weakSpots`. They also see the passed exercises with their attempts, on the state as
  `progress` (built by the turn from `exerciseAttempts`). Nothing else of the pattern reaches them.
  A weak spot never changes mastery or an unlock.

The records the function takes are minimal shapes of its own (one entry per evidence row, exercise,
submission, quiz answer, activity event and decision), so the stores it reads through are not coupled
to it. A store the turn was not given contributes nothing.

## Verified imports

- Runtime importers of `gatherLearningPattern`: `turn/` for redraws and
  `co-learner/learning-context.ts` for the Teacher's nested Learning context.
- Type-only importers include `co-learner/learning-context.ts` (`LearningPattern` on `LearningContext`),
  `storage/decision-log.ts` and `storage/supabase-decision-log.ts` (the snapshot on `DecisionRecord`).
- Tests: `learning-pattern.test.ts` (the pure function: determinism under reordered input, the
  mistake sources, duplicates, the threshold, same-target resolution, no decay,
  recurring errors, attempts, rungs, materials seconds) and `learning-pattern-turn.test.ts` (the
  pattern reaches the Teacher's prompt and the decisions, the student sees plain
  words with a count, mastery is untouched).
