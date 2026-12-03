# Component: learning plan

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

`web/server/learning-plan/index.ts`, the Teacher's learning plan for one module: the steps, their wording,
and the view the student sees. A plan is one to five steps, in the order the student should do them, each
pointing at the module's own materials, one of its quiz questions, one of its exercises, or the module's
unresolved mistakes while it is a weak spot. The student agrees before it
starts, and agreeing is recorded as a new revision, so a plan is never rewritten. Part of
[server/00-overview.md](00-overview.md).

Legend: solid = runtime import, dashed = type-only import. Blue = this component, grey = other components.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  turn["<b>turn/handle-turn.ts</b>"]:::near
  decide["<b>verify-shield/decide.ts</b>"]:::near
  planStore["<b>storage/learning-plan-store.ts</b>"]:::near
  supabasePlanStore["<b>storage/supabase-learning-plan-store.ts</b>"]:::near
  turnTypes["<b>shared/turn.ts</b>"]:::near

  plan["<b>learning-plan/index.ts</b><br/>planStepLimit, planStepKey,<br/>planStepTitle, planView,<br/>LearningPlan, PlanStep"]:::comp

  turn -->|"planView"| plan
  turn -.->|"type: LearningPlan"| plan
  decide -->|"planStepKey, planStepLimit"| plan
  planStore -.->|"types: LearningPlan, PlanStep"| plan
  supabasePlanStore -.->|"types: LearningPlan, PlanStep,<br/>PlanStepKind"| plan
  plan -.->|"types: LearningPlanView,<br/>LearningPlanStepView"| turnTypes
```

## What a plan is

| Part | Shape | Notes |
|---|---|---|
| Step kind | `materials`, `quiz`, `exercise`, `approach`, `try` or `review_mistakes` | A `materials` step points at all of the module's materials and a `review_mistakes` step at the module's own mistakes; both carry an empty ref |
| Step ref | A question or exercise id | Only ids of the module the student opened |
| Step reading | `{ passageId, documentTitle, section, page }`, optional, materials steps only | A passage from this plan or revision's research findings to read, shown under the step in the plan panel. The VerifyShield drops a reading naming any other passage; the server fills in where the passage is from the findings |
| Step reason | `{ findingId, text }`, optional | A [Planning brief](06-agents.md) or research finding the step was kept for, and the sentence the student reads. The VerifyShield drops a reason it cannot ground and the step stays |
| Plan | Module id, revision, steps, current step, agreed time, created time, trigger, decision turn | The highest revision for a student and module is the plan in force |
| Agreement | `agreedAt` | Null while the plan is only proposed; pressing Start appends a new revision with the time instead of updating the row |

`planStepKey` is the step's stable id in its plan (`materials` or `review_mistakes`, else `kind:ref`). `planStepTitle` reads the
step's words from the module content, so they always match what the step points at; a step whose target the
module no longer has has no title. `planView` is what the student sees: `steps` (each with its id, title, whether
it is the current one and its `reason`, the step's sentence or null), `revision`, `agreed` and `currentStep`. A
step that no longer matches the module is left out of the view rather than shown with no words.

## Progress and revision

`learning-plan/progress.ts` (re-exported by `index.ts`) holds `planProgress(plan, records, failureLimit)`, a pure
function of the student's verified records of the module: sandbox-checked submissions, marked quiz answers,
the activity log and the seconds on the materials. It returns which steps are `done`, the `currentStep` (the first
step not done), the `triggers` since the plan's latest revision and whether the student's `approachAwaitingTry`.

| Step | Done when |
|---|---|
| `materials` | the plan is agreed and the module's materials have 60 seconds (`materialsSecondsNeeded`) |
| `quiz` | the question's answer is recorded right |
| `approach` | an `approach_written` event for the exercise after this revision: the student's next message while the step is current |
| `try` | a run or a checked submission on the exercise at or after the approach |
| `exercise` | a sandbox-verified pass |
| `review_mistakes` | the module is no longer a weak spot: fewer than two mistakes stay unresolved |

Nothing is done before the student agreed. Triggers, mostly strictly after the revision's `createdAt`: `failed_submissions`
(the same exercise failed `Course.failuresBeforeRevision` times, three unless the course spec's optional
`failuresBeforeRevision` says otherwise), `wrong_quiz_answer` and `step_done` (the current step moved past the one the revision recorded). A revision clears those
timed triggers. `repeated_mistakes` is the exception: the module being a weak spot is the student's state, not
one timed event, so it is raised from the learning pattern's `weakSpots` while the latest revision has no
`review_mistakes` step, and it survives a revision that leaves the step out. `revise_plan` is ruled only when a trigger is present; otherwise the VerifyShield turns it
into a `continue_plan` check-in.

A revision row records `trigger` (the triggers the server saw, never the model's claim) and `decisionTurnId`, the turn
whose decision-log entries ruled on it. A revised plan keeps `agreedAt`. Agreeing copies both from the plan it agrees to.

## How it is used

- The [turn](02-turn.md) asks the Teacher for a plan (`Teacher.plan`) after a failed verified submission, a wrong
  quiz answer in a Teacher turn, or a student request from the panel or chat. The module must have no plan in force.
  The Co-learner writes the [Planning brief](06-agents.md) before the Teacher proposes.
  The [VerifyShield](03-verify-shield.md) rules on `propose_plan`. The first allowed or downgraded plan is stored as revision 1.
- A `plan_start` turn reads the latest plan and, while it is unagreed, appends the next revision with
  `agreedAt` set to the turn's clock. Starting a module with no plan, or one already agreed, changes
  nothing.
- A `revise_plan` the VerifyShield allows or downgrades (with the steps that fit) is written by the turn as the
  next revision; a block writes nothing. A turn whose plan has a trigger builds a fresh Planning brief before the
  Teacher proposes, and records it as a decision only when the revision is written. `continue_plan` writes nothing. A right quiz answer that finishes a step,
  a message while an `approach` step is current, and an `idle` turn each run the Teacher over the plan; see
  [turn](02-turn.md).
- Plans never touch mastery or an unlock: proposing and agreeing are a read of the student's records and
  a write of the plan only.
- The returned state carries `learningPlan` (`LearningPlanView | null`); the web app shows it as a
  checklist above the materials, each step with its reason when it has one, with Start until the plan is agreed. With no plan, it shows “No learning plan yet” and an “Ask for a plan” button.

## Verified imports

- Imports: type only from `shared/turn` (`LearningPlanView`, `LearningPlanStepView`). Pure: no I/O, no
  clock, no package.
- Runtime importers: `turn/handle-turn.ts` (`planView`), `verify-shield/decide.ts` (`planStepKey`,
  `planStepLimit`). `turn/handle-turn.ts` also type-imports `LearningPlan`.
- Type-only importers: `storage/learning-plan-store.ts` and `storage/supabase-learning-plan-store.ts`
  (`LearningPlan`, `PlanStep`, `PlanStepKind`). A row stored before
  [ADR 0015](../../../adr/0015-a-mistake-is-a-mistake-and-the-misconception-library-is-retired.md) may hold a
  `misconception` step. `presentPlan` leaves it out and reads each remaining step once, with the current step
  counted over what remains. A revision whose steps were all retired is read with `allStepsRetired`; the turn
  treats it as no plan in force, does nothing on Start, and proposes the next revision on a sign or request.
  A stored `misconception` trigger stays as text, and agreeing does not copy it into the new revision.
- Tests: `learning-plan.test.ts` (titles, keys, the view with and without a step reason, a stale step left out), `retired-misconception-history.test.ts` (stored misconception steps left out without repeats, a weak spot still raising `repeated_mistakes`, and Start, open and request on such plans through `handleTurn`), `learning-plan-turn.test.ts`
  (propose once, agree as a new revision, survive reload, mastery untouched, previews never propose, the review
  step offered, revised onto through the scripted Teacher and marked done once the weak spot clears, the brief
  written before the first plan, a step reason shown and stored), `learning-plans-migration.test.ts` (the table, the revision constraint and its grants, on PGlite), `plan-progress.test.ts` (each step kind's done rule and each trigger, including a weak spot that is answered by the review step), `plan-revision-turn.test.ts` (revisions as failures make a weak spot, after a wrong answer or a finished step, and none for how one submission is written; the approach; the quiet check-in; the review revision; the brief written before a revision and its step reason kept), `plan-revision-migration.test.ts` (the trigger and decision columns and the new activity events, on PGlite) and `planning-brief-migration.test.ts` (the `brief` column and the step-shape constraint, with old rows still read, on PGlite).
