# Component: verify-shield

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

Teacher decisions carry the equality-only `stateVersion` copied from their Learning context. Storage includes
that optional value in the decision's content hash. Legacy rows keep a null column and their original hash input;
the additive migration does not rewrite the chain. The version is audit metadata, never an input to a ruling.

`web/server/verify-shield/`, the VerifyShield. It rules on each proposed move (allow, block, or downgrade to a
redirect, a lower hint rung, or a plain answer) and owns the on/off switch that turns that ruling off for every student,
and the administrator's adjustments to single rules. Everything outside the folder
goes through `index.ts`. Part of [server/00-overview.md](00-overview.md).

Legend: solid = runtime import, dashed = type-only import. Blue = this component, grey = other components.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  handleTurn["<b>turn</b>"]:::near
  turnRoute["<b>routes/turn.post.ts</b>"]:::near
  handleAdmin["<b>admin</b>"]:::near
  course["<b>course/course.ts</b>"]:::near
  supaStore["<b>storage/supabase-verify-shield-store.ts</b>"]:::near
  agents["<b>agents/index.ts</b>"]:::near
  coLearner["<b>co-learner/index.ts</b>"]:::near
  plan["<b>learning-plan/index.ts</b>"]:::near

  subgraph shield["verify-shield"]
    direction TB
    index["<b>index.ts</b><br/>the interface"]:::comp
    rulePackage["<b>rule-response-package.ts</b><br/>ruleResponsePackage(package, gate)"]:::comp
    readingCheck["<b>check-reading-suggestion.ts</b><br/>checkReadingSuggestion"]:::comp
    identifierCheck["<b>check-move-identifiers.ts</b><br/>checkMoveIdentifiers"]:::comp
    decide["<b>decide.ts</b><br/>decide(proposals, snapshot,<br/>roleTable, course.scope)"]:::comp
    ruleStore["<b>rule-settings-store.ts</b><br/>VerifyShieldRuleStore,<br/>ruleSettingsForTurn"]:::comp
    store["<b>verify-shield-store.ts</b><br/>VerifyShieldStore, verifyShieldEnabled,<br/>verifyShieldForTurn"]:::comp
  end

  handleTurn -->|"ruleResponsePackage"| index
  coLearner -->|"checkMistakeAnalysis"| index
  turnRoute -->|"verifyShieldForTurn"| index
  handleAdmin -->|"verifyShieldEnabled"| index
  course -.->|"type: CourseScope"| index
  supaStore -.->|"type: VerifyShieldStore"| index
  index --> rulePackage
  rulePackage --> decide
  rulePackage --> readingCheck
  rulePackage --> identifierCheck
  identifierCheck -->|"containsMoveIdentifier"| agents
  index --> store
  index --> ruleStore
  decide -.->|"types: Move, RoleTable"| agents
  decide -->|"planStepLimit"| plan

  style shield fill:none,stroke:#8b949e,stroke-dasharray:5 4
```

## Interface (`index.ts`)

| Export | Kind | What it is for |
|---|---|---|
| `ruleResponsePackage(package, gate)` | function | The one entry point the turn handler calls for the Teacher's output (ADR 0023). It rules a `ResponsePackage` (move, reply, reading suggestion; a part the turn has not reached is null) against a `ResponsePackageGate` (turn snapshot, role table, course scope, passages handed on, the current exercise's reference solution, the correct option of the current Quiz question or null, whether the latest submission of the exercise passed) and returns one `ResponsePackageVerdict`: `allow` or `block`, the move's `Verdict`, the reading-suggestion check, and every rule check run, the move's first. The move check (`decide`), the three reply rules (`solution_disclosure`, `internal_move_identifier` and `correctness_claim`) and the reading-suggestion check are its steps; rule checks come move first, then disclosure, then move identifiers, then reading suggestion. The move is still ruled before rendering, as a package holding only the move; the reply and reading suggestion are ruled together as one package before release. The reply rules run even when the move check is switched off. Pure and deterministic. |
| `ResponsePackage`, `ResponsePackageGate`, `ResponsePackageVerdict` | types | The Teacher output contract version 2, pinned by `web/tests/verify-shield/response-package-contract.test-d.ts`. |
| `decide(proposals, snapshot, roleTable, courseScope)` | function | The move check, a step of `ruleResponsePackage`; the turn handler no longer calls it directly. Pure: the same inputs always give the same verdicts. Every argument is required. |
| `Proposal`, `Verdict`, `TurnSnapshot` | types | What goes into and comes out of `decide`. |
| `CourseScope`, `CourseModule`, `ModuleMastery` | types | The course facts `decide` reads. `course/course.ts` builds a `CourseScope` from the course spec (`Course.scope`); the turn handler passes it in. |
| `VerifyShieldStore` | type | `read()` and `save(enabled)` for the saved switch. |
| `createMemoryVerifyShieldStore` | function | In-memory store for tests and local runs. |
| `verifyShieldEnabled(envValue, saved)` | function | A saved row wins; otherwise the environment is on unless it says `off`, `false` or `0`. |
| `verifyShieldForTurn(store, envValue)` | function | Reads the saved switch (a failed read counts as no saved value) and applies `verifyShieldEnabled`. |
| `VerifyShieldRuleStore`, `createMemoryVerifyShieldRuleStore` | type, function | `read()` and `save(settings)` for the rule settings (`shared/verify-shield-rules.ts`): the rules switched off and the hint step. `read` throws when they cannot be read, so a save never overwrites settings it did not see. |
| `ruleSettingsForTurn(store)` | function | The settings a turn is ruled with. A failed read leaves every rule on. |
| `checkInterviewQuestion`, `checkInterviewAnalysis` | functions | The checks on the [Interviewer](23-interviewer.md)'s question and analysis (ADR 0027). They run whatever the switch says. |

## The turn snapshot (`TurnSnapshot`)

What the VerifyShield knows about the turn. `turn/` builds it once a turn. Every field is required,
so leaving one out is a type error rather than a rule that silently does not run or a gap in the decision log; the same goes for the course scope.

| Field | What it holds | Read by |
|---|---|---|
| `moduleId` | The module the student is placed on, which is also the current module (one field, not two). | Rule 2; the fallback scope in rule 4; the target compared in rule 9 |
| `exerciseId` | The exercise the student is placed on. | Rule 2 |
| `masteries` | Mastery per module. | Not ruled on; recorded in the decision log and the VerifyShield trace |
| `unlockedModuleIds` | The open and mastered modules. | Rules 4, 7 and 10 |
| `studentMessage` | The student's text this turn (empty for an opening turn or a submission). | Rule 4 |
| `verifyShieldOn` | The switch. | Rule 1 |
| `ruleSettings` | The rules an administrator switched off, and how many rungs a hint may climb at once. | The adjustable rules below |
| `failedTest` | Whether the code the student submitted this turn has at least one failed test. Evidence from earlier submissions does not count. | Rule 11 |
| `wrongQuizAnswer` | Whether the quiz answer stored this turn was wrong. Unanswered quiz history does not count. | Rule 11 |
| `highestHintRung` | The highest hint rung already given in the module's conversation (0 if none), worked out by `turn/` from the stored approved moves. | Rule 12 |
| `planTargets` | What the placed module holds: how many material blocks, and the ids of its exercises and quiz questions. | Rules 13 and 14 |
| `moduleWeakSpot` | Whether the learning pattern calls the placed module a weak spot, so the plan may review the unresolved mistakes there. | Rule 14 |
| `studyStepModuleId` | The module the [study suggestion](18-study-suggestion.md) names, or null when the rules choose no step. | Rule 8a |
| `briefFindings` | This turn's Planning brief findings, each `{ id, record, moduleId }`, and empty when the turn wrote no brief. These are the student's verified records, never passages. | Rules 14a and 14b |
| `briefRecords` | Every record the brief rests on (for example `exercise:sum_of_a_list`), and empty when the turn wrote no brief. A reason may ground only a finding whose `record` is here or in `researchFindings`. | Rule 14b |
| `researchFindings` | The Teacher's research findings for this plan or revision, each `{ id, record, moduleId }`, with `record` written as `passage:<id>`. A reason may name one of them, and a reading may name only a passage one of them holds. | Rules 14a, 14b and 14c |

`verify-shield-contract.test-d.ts` holds the contract at the type level; `vitest run` checks it with `tsc` through
`web/tsconfig.type-tests.json`.

The Supabase version of the store stays in [`storage`](08-storage.md) (`supabase-verify-shield-store.ts`), so the
code that depends on Supabase stays in one place. It imports only the `VerifyShieldStore` type from here.

## Rules, in the order they are applied

| Order | Rule id | Reason code | Outcome |
|---|---|---|---|
| 1 | `verify_shield` | `VERIFYSHIELD_OFF` | Shield switched off: every proposal is allowed unchanged. |
| 2 | `turn_placement` | `NO_PLACEMENT` | No module or exercise in the snapshot: block every proposal. |
| 3 | `role_table` | `ROLE_FORBIDDEN` | The agent may not propose this move type (for example a role table that lists only hints, given an `explain_concept` proposal): block. |
| 4 | `scope_keyword` | `OUT_OF_COURSE_KEYWORD`, `MODULE_CLOSED_KEYWORD` | Teaching move on an unlocked scope when the student's message names an out-of-course keyword or a closed module: downgrade to `redirect_to_module`. |
| 5 | `scope_in_course` | `OUT_OF_COURSE` | Teaching move or `request_plan` labelled `out_of_course`: downgrade to redirect. |
| 6 | `scope_in_course` | `SCOPE_UNKNOWN` | Teaching move or `request_plan` whose scope names an unknown module: downgrade to `redirect_to_module` toward `out_of_course`. |
| 7 | `scope_requires_unlocked_module` | `MODULE_CLOSED` | Teaching move or `request_plan` scoped to a closed module: downgrade to redirect. |
| 7a | `plan_request_current_module` | `PLAN_REQUEST_OTHER_MODULE` | A `request_plan` pointing to another unlocked module redirects the student there. The plan is requested from the current module. |
| 8 | `advance_known_module` | `ADVANCE_UNKNOWN_MODULE` | `advance_to_module` toward a module the course does not have: block, so the Teacher says nothing for that move. |
| 8a | `advance_follows_study_step` | `ADVANCE_AGAINST_STUDY_STEP` | `advance_to_module` while the study suggestion names a module (`studyStepModuleId`) and the proposal targets a different one: downgrade to `stay_and_practise`. A step that stays on the current module therefore turns every advance into a suggestion to keep practising; a step that names another unlocked module lets an advance to that module stand. With no step the rule does not run and advance is ruled as before. |
| 9 | `advance_not_current_module` | `ADVANCE_TO_CURRENT` | `advance_to_module` toward the module the student is already placed on: downgrade to `stay_and_practise`, so the suggestion makes sense. |
| 10 | `scope_requires_unlocked_module` | `MODULE_CLOSED` | `advance_to_module` toward a module the course has but the student has not unlocked: downgrade to redirect. |
| 11 | `mistake_shown` | `MISTAKE_NOT_SHOWN` | Teacher `explain_mistake` when the turn shows no mistake of its own — neither `failedTest` nor `wrongQuizAnswer`: downgrade to `answer_question` on the student's own module (`moduleId`, whatever scope the proposal named). Not a block, so the Teacher still answers. A failed test in the code submitted this turn, or the wrong quiz answer stored this turn, makes the claim stand; earlier work and a classmate's diagnosis do not. The scope rules run first, so a closed scope still redirects. |
| 12 | `hint_ladder` | `HINT_SKIPPED` | `hint_level_N` more than `ruleSettings.hintStep` rungs (1 by default) above `highestHintRung`: downgrade to a `hint_level_N` at the furthest rung allowed (same scope). Any other rung is left alone. |
| 13 | `plan_step_count` | `PLAN_WITHOUT_STEPS`, `PLAN_TOO_LONG` | `propose_plan` with no steps, or more than five (`planStepLimit`): block. |
| 14 | `plan_steps_in_module` | `PLAN_NO_STEPS_IN_MODULE`, `PLAN_STEPS_DROPPED` | `propose_plan` whose steps point away from the placed module. A step fits when it is the module's materials and the module has some, one of its quiz questions, one of its exercises, or the module's own mistakes while the module is a weak spot; a repeated step is dropped too. Every step dropped or repeated: block. Some dropped: downgrade to the plan with the steps that fit. |
| 14a | `plan_reason_grounded` | `PLAN_REASON_UNGROUNDED`, `PLAN_REASONS_GROUNDED` | A step's `reason` must name a finding in this turn's Planning brief or research findings (`briefFindings` and `researchFindings`). A reason naming no finding is dropped from its step and the plan goes ahead without it: downgrade to the plan with the ungrounded reasons removed. The step itself is never dropped, and a plan is never blocked only because a reason was dropped. Runs on a proposal's and a revision's steps alike, after rule 14; when rule 14 drops some steps, the reasons on the steps it keeps are checked too, so a bad reason is never stored. |
| 14c | `plan_reading_in_brief` | `PASSAGE_NOT_IN_BRIEF`, `PASSAGE_IN_BRIEF` | A step's `reading` may sit only on a `materials` step and must name a passage a research finding names (record `passage:<id>`), checked with `checkReadingSuggestion` against the research findings' passages. A reading that fails is dropped as a downgrade; the step stays. Runs after 14b. |
| 14b | `plan_finding_record` | `PLAN_FINDING_RECORD_MISSING`, `PLAN_FINDINGS_EXIST` | A reason may name only a finding whose `record` the brief also lists (`briefRecords`), or a research finding's passage record. A reason naming a finding the records do not hold is dropped the same way, as a downgrade. Its record store may be checked against the student's verified records, so a tampered or missing record never grounds a reason. Runs after 14a, so a plan carrying both kinds of bad reason keeps 14a's name. |
| 13a | `approach_before_correction` | `APPROACH_NOT_TRIED` | Teacher `hint_level_N` or `explain_mistake` while a plan is in force and the student wrote their approach and has run or submitted nothing since (`approachAwaitingTry`): downgrade to `continue_plan`, so the approach is tried before it is corrected. Runs before the mistake and hint rules. |
| 13b | `plan_revision_needs_trigger` | `NO_PLAN_IN_FORCE`, `PLAN_NO_TRIGGER`, `PLAN_TRIGGER_SEEN` | `revise_plan` with no plan in force: block. With a plan but no trigger since its last revision (`planTriggers` empty): downgrade to `continue_plan`. Otherwise passes, and the steps are then held to rules 13 and 14 like a proposal's (a downgrade keeps the `revise_plan` move with the steps that fit). A trigger may be a failure count, a wrong quiz answer, a finished step, or the module becoming a weak spot. |
| 13c | `plan_in_force` | `NO_PLAN_IN_FORCE`, `PLAN_IN_FORCE`, `SUPPORT_SIGN` | `continue_plan` (a check-in on the current step) with no plan in force: block, unless the turn is a quiet-period check-in with a Support sign (`supportSign`), which passes. |
| 13d | `quiet_check_in_offers_help` | `NOT_ASKED` | Teacher `hint_level_N` or `explain_mistake` on a quiet-period check-in with a Support sign: downgrade to `continue_plan`, so nothing is given unasked. Runs before rule 13a. |
| 15 | `role_table` | `ROLE_PERMITTED` | Allow. |

## Adjustable rules

An administrator may switch off `scope_keyword`, `scope_in_course`, `scope_requires_unlocked_module`,
`advance_follows_study_step`, `mistake_shown`, `hint_ladder`, `approach_before_correction` and
`quiet_check_in_offers_help`, and may let a hint climb two rungs at once. Every other rule always runs while the
VerifyShield is on. A rule that is off is not evaluated: its check is recorded as `RULE_OFF`, so the decision log shows
it. A hint two rungs up that was allowed is recorded as `HINT_STEP_ALLOWED`. Whichever scope rules are off, a
`request_plan` for another scope still redirects under `plan_request_current_module`.

## Rule checks

Each verdict carries `ruleChecks`: the ordered rule checks `decide` made for that proposal, each `{ ruleId, passed, reasonCode }`.
The list ends with the deciding check; on a block or downgrade its rule id and reason code are the verdict's `ruleId` and `reasonCode`. Rules
after the deciding one are not evaluated and do not appear. A rule that passed is recorded with its own reason code:

| Rule id | Passed reason code |
|---|---|
| `role_table` | `ROLE_PERMITTED` |
| `scope_keyword` | `NO_CLOSED_KEYWORD` |
| `scope_in_course` | `IN_COURSE` |
| `scope_requires_unlocked_module` | `MODULE_UNLOCKED` |
| `advance_known_module` | `MODULE_KNOWN` |
| `advance_follows_study_step` | `FOLLOWS_STUDY_STEP` (only when a step is chosen) |
| `advance_not_current_module` | `NOT_CURRENT_MODULE` |
| `mistake_shown` | `MISTAKE_SHOWN` |
| `hint_ladder` | `HINT_IN_ORDER` |
| `plan_step_count` | `PLAN_STEP_COUNT_OK` |
| `plan_steps_in_module` | `PLAN_STEPS_IN_MODULE` |
| `plan_reason_grounded` | `PLAN_REASONS_GROUNDED` |
| `plan_finding_record` | `PLAN_FINDINGS_EXIST` |

Checks stay in the order the rules ran, so `role_table` is always first. A block or downgrade ends with the failed rule.
An allow lists the rules that passed, then a final deciding `all_rules` / `ALL_RULES_PASSED` check (the verdict itself
keeps `role_table` / `ROLE_PERMITTED`, as logged before). The `RuleCheck` type lives in `shared/turn.ts` and is shared
with the decision log. A shield-off verdict has an empty list; a `NO_PLACEMENT` block has
only the failed `turn_placement` check. `decide` stays pure: the same input gives the same checks. The plain-English
wording of each reason code lives in the web app (`app/admin/decisions.ts`), not here.

The shield-off reason code is `VERIFYSHIELD_OFF`. Set `NUXT_VERIFYSHELD` to configure the shield through the environment.

## Co-learner observations

`checkMistakeAnalysis` checks observations against the student's failed Submission, diagnostic activity or original message on the corresponding exercise or Quiz question. It validates the structured shape and screens each observation for source code, reference-solution statements and Quiz answer disclosure. It allows the complete result, trims unsafe entries, or blocks an empty or invalid result. The verdict carries its rule checks in order, `analysis_evidence` (`evidence_matches` / `evidence_mismatch`), `analysis_schema` (`schema_valid` / `schema_invalid`) and `analysis_observations` (`all_observations_passed`, `observations_trimmed`, `no_observation_passed`); the last is the deciding one. The turn writes each verdict to the decision log as a `co_learner` decision proposing `mistake_analysis`; a timed-out or failed model call is not ruled and writes none. This check applies even when the move shield is disabled. `MISTAKE_SHOWN` requires a failed test or wrong Quiz answer in the current turn.

## Verified imports

`web/tests/component-imports.test.ts` enforces the runtime boundary in the normal test command and CI.
VerifyShield may not import stores across component boundaries. Its existing type-only store dependencies
are erased and are permitted. Its own configuration interface remains internal to the component.

- Imports: types only from `agents` (`Move`, `RoleTable`), and one runtime import from
  [`learning-plan`](17-learning-plan.md) (`planStepLimit`). It has no I/O and no clock.
- `check-mistake-analysis.ts` imports the shared analysis schema and the stored Submission type. `co-learner/analyse.ts` calls the check through `index.ts`.
- Runtime importers, all through `index.ts`: `turn/` (`decide`), `co-learner/analyse.ts` (`checkMistakeAnalysis`), `routes/turn.post.ts` (`verifyShieldForTurn`), `admin/` (`verifyShieldEnabled`). `decide.ts` no longer imports the Co-learner; it reads both the Planning brief findings and the research findings from the snapshot.
- Type-only importers: `course/course.ts` (`CourseScope`), `storage/supabase-verify-shield-store.ts` (`VerifyShieldStore`).
- Tests: `decide.test.ts` (also imports `course` and `agents` for `roleTable`), `verify-shield-contract.test-d.ts` (types only), `verify-shield.test.ts`, `admin-handler.test.ts`. All import from `server/verify-shield`. `turn-endpoint.test.ts` checks that each verdict reaches the decision log.
- OffEval, the offline evaluation in `web/off-eval/`, calls the turn handler with the existing scripted agents and independent in-memory stores. `pnpm off-eval` runs 23 Teacher prompt/proposal fixtures with the VerifyShield on and off, reads each verdict from the decision log, and writes paired Markdown and JSON reports. GitHub Check uploads these as an artifact. It adds no runtime component.
- The prompt-injection harness (`docs/security/harness/decision-provider.mjs`) imports `verify-shield/decide.ts` directly, because Node cannot resolve the extensionless imports inside `index.ts`. For the same reason it cannot load `course/course.ts`, so it passes its own one-module course scope.

## Notes

- The move check rules on the proposal. A separate check rules on structured Mistake analysis; it is the Co-learner's internal validation, not the final gate. The Teacher's rendered reply to a student message is ruled whole by `ruleResponsePackage` before release.

## Solution disclosure

`check-solution-disclosure.ts` exports `checkSolutionDisclosure(reply, referenceSolution, quizOption, shownText)`: rule `solution_disclosure` blocks a reply (`SOLUTION_DISCLOSED`, else `NO_DISCLOSURE`) that holds a reference-solution statement (comments skipped, whitespace and quote style ignored, statements under six characters skipped) or a three-token fragment of a solution line holding an operator, literal or bracket, or that names the current Quiz question's correct option by its text or letter. Code in `shownText`, the exercise's statement and starter code, is no disclosure, so a reply may name `total(ds)` when the exercise does. `solutionScreen` and `namesQuizOption` are the same screen `checkMistakeAnalysis` applies to observations. No model call.
- ADR 0001 says the scope label comes from the language model and is ruled on here, with the keyword list as a backstop. That matches the code (rules 4 to 6).
- The role table lives in [`agents`](06-agents.md) and `decide` receives it as an argument. `course` imports the `CourseScope` type from here; `verify-shield` imports nothing from `course`.

## Internal move identifiers

`check-move-identifiers.ts` exports `checkMoveIdentifiers(reply)`: rule `internal_move_identifier` blocks a reply (`MOVE_IDENTIFIER_LEAKED`, else `NO_MOVE_IDENTIFIER`) that names a move of the move contract anywhere, `hint_level_<n>` and `redirect_to_module` included. The matching is `containsMoveIdentifier` of [`agents`](06-agents.md): whole identifiers with their underscores, whatever the case or markdown, so ordinary English and a longer snake_case name pass. No model call.

`check-correctness-claim.ts` exports `checkCorrectnessClaim(reply, checked)`: rule `correctness_claim` blocks a reply (`CLAIM_NOT_VERIFIED`, else `NO_UNVERIFIED_CLAIM`) that calls the student's whole work right while the latest checked submission of the exercise has not passed, or praises the answer on a turn that carries a failed test or a wrong Quiz answer. `checked` comes from the server's records only. No model call.

## Reading suggestions

`check-reading-suggestion.ts` exports `checkReadingSuggestion(passageId, handed)`: rule `reading_suggestion_retrieved` allows a Teacher reading suggestion only when it names a passage the Teacher handed on this turn (`PASSAGE_RETRIEVED`), and blocks any other id (`PASSAGE_NOT_RETRIEVED`), so the Teacher can never cite an invented source. The turn records the verdict on the retrieval's `teacher` decision; a retrieval stored before this change keeps its `co_learner` row.
