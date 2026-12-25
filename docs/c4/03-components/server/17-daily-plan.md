# Component: daily plan

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

`web/server/daily-plan/index.ts`, today's plan for one student: one to three items from the unlocked
modules, made once a day in Vietnam and ticked from the student's records
([ADR 0028](../../../adr/co-learner.md)). Nobody agrees to it and it is never revised. Part of
[server/00-overview.md](00-overview.md).

Legend: solid = runtime import, dashed = type-only import. Blue = this component, grey = other components.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  turn["<b>turn</b>"]:::near
  decide["<b>verify-shield/decide.ts</b>"]:::near
  review["<b>staff-review</b>"]:::near
  planStore["<b>storage/daily-plan-store.ts</b><br/>supabase-daily-plan-store.ts"]:::near
  old["<b>learning-plan/index.ts</b><br/>old module plans, read only"]:::near
  turnTypes["<b>shared/turn.ts</b>"]:::near

  plan["<b>daily-plan/index.ts</b><br/>dailyPlanCandidates,<br/>dailyPlanStepViews,<br/>dailyPlanStepDone"]:::comp

  turn -->|"dailyPlanCandidates, dailyPlanStepViews"| plan
  decide -->|"dailyPlanStepId, dailyPlanStepLimit"| plan
  review -->|"dailyPlanStepTitle, dailyPlanStepDone"| plan
  review -->|"planStepTitle"| old
  planStore -.->|"type: DailyPlan"| plan
  plan -.->|"type: DailyPlanStepView"| turnTypes
```

## What a plan is

| Part | Shape | Notes |
|---|---|---|
| Plan | Day (Vietnam date), steps, `source` (`teacher` or `fallback`), decision turn, created time | One per student, course and day; the first stored wins |
| Step | `moduleId`, `kind` (`materials`, `quiz`, `exercise` or `review_mistakes`), `ref` | The ref is a question or exercise id, empty for materials and review |
| Step reason | `{ findingId, text }`, optional | A [Planning brief](21-co-learner.md) finding, or the fact the server wrote about that item. The VerifyShield drops any other and the step stays |

**Candidates** (`dailyPlanCandidates`) are every unfinished item of the unlocked modules, in course
order: materials, quiz questions, exercises. A module that is a weak spot offers its review step first.

**Done** (`dailyPlanStepDone`): 60 seconds on the materials, a right quiz answer, a sandbox pass, or for
a review the module no longer being a weak spot. Work done before the plan was made counts, so a
finished item is never a candidate.

## How it is used

- The workspace posts a `daily_plan` event when the state says `missing`. The [turn](02-turn.md) asks
  the Teacher to pick from the candidates, keeps only candidates in course order, and stores the plan.
  With no Teacher pick (no model, an error, 20 seconds, a used-up allowance or a blocked plan) it stores
  the first three candidates without reasons. During an Interview nothing is made.
- Every redraw carries `dailyPlan`: `ready` with its steps, `missing`, `practise` (nothing left to add
  but an open module is unmastered), `complete` or `unavailable`. Reading it calls no model. A stored
  step the course no longer has is left out.
- A plan never touches mastery or an unlock.
- Module plans made before ADR 0028 stay in `learning_plans`. Only [Staff review](15-staff-review.md)
  reads them, through `learning-plan/index.ts`; nothing writes them.

## Verified imports

- Imports: type only from `shared/turn`. Pure: no I/O, no clock, no package.
- Runtime importers: `turn/`, `verify-shield/decide.ts`, `staff-review/`.
- Type-only importers: the daily plan and staff review stores.
- Tests: `daily-plan-turn.test.ts` (through `handleTurn`), `daily-plans-migration.test.ts`,
  `decide.test.ts`, `staff-review-handler.test.ts`, `retired-misconception-history.test.ts` (old module plans).
