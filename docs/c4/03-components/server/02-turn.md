# Component: turn

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

`web/server/turn/`, the turn handler. `handle-turn.ts` runs one turn: it reads the student's standing, asks the Teacher
for a move, has the VerifyShield rule on them, renders text for approved moves, stores the conversation and
returns the screen state. A submission is judged by its tests alone; no static check reads its code
([ADR 0015](../../../adr/0015-a-mistake-is-a-mistake-and-the-misconception-library-is-retired.md)). Part of [server/00-overview.md](00-overview.md).

Legend: solid = runtime import, dashed = type-only import. Blue = this component, grey = other components.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  turnRoute["<b>routes/turn.post.ts</b>"]:::near
  handleTurn["<b>turn/handle-turn.ts</b><br/>handleTurn, streamTurn,<br/>studentIdForTurn"]:::comp

  shield["<b>verify-shield/index.ts</b>"]:::near
  course["<b>course/index.ts</b>"]:::near
  agents["<b>agents/index.ts</b>"]:::near
  coLearner["<b>co-learner/index.ts</b>"]:::near
  studentModel["<b>student-model/index.ts</b>"]:::near
  conversation["<b>storage/conversation-store.ts</b>"]:::near
  decisionLog["<b>storage/decision-log.ts</b>"]:::near
  quizStore["<b>storage/quiz-answer-store.ts</b>"]:::near
  allowance["<b>storage/daily-turn-allowance.ts</b>"]:::near
  activity["<b>activity-recorder/index.ts</b>"]:::near
  sandbox["<b>sandbox/index.ts</b>"]:::near
  pattern["<b>learning-pattern/index.ts</b>"]:::near
  plan["<b>learning-plan/index.ts</b>"]:::near
  planStore["<b>storage/learning-plan-store.ts</b>"]:::near
  suggestion["<b>study-suggestion/index.ts</b>"]:::near
  suggestionStore["<b>storage/study-suggestion-store.ts</b>"]:::near
  turnTypes["<b>shared/turn.ts</b>"]:::near

  turnRoute -->|"handleTurn, streamTurn,<br/>UnknownExerciseError"| handleTurn
  handleTurn -->|"decide"| shield
  handleTurn -->|"defaultCourseId, studyModule,<br/>canonicalModuleId, presentedRoadmap,<br/>redirectText, ..."| course
  handleTurn -->|"moveKey, roleTable,<br/>submissionCheckForResult"| agents
  handleTurn -->|"learningContext, planningBrief,<br/>planningBriefMove"| coLearner
  handleTurn -.->|"types: CoLearner, ActivityAnalysis,<br/>ChatAnalysis, PlanningBrief, BriefModule"| coLearner
  handleTurn -->|"estimateCourse, standingFor,<br/>furthestUnlockedModuleId,<br/>createMemoryEvidenceStore,<br/>readStoredMastery, saveMasteryFromEvidence,<br/>storedCourseEstimate"| studentModel
  handleTurn -.->|"type: CourseEstimate, CourseStanding,<br/>EvidenceStore, MasteryStore, StoredMastery"| studentModel
  handleTurn -.->|"type: Agents, Move, TeacherContext,<br/>SubmissionCheck"| agents
  handleTurn -->|"createMemoryQuizAnswerStore"| quizStore
  handleTurn -->|"dailyProposingTurnLimit"| allowance
  handleTurn -->|"couldNotCheck"| sandbox
  handleTurn -->|"learningPattern"| pattern
  handleTurn -->|"planView"| plan
  handleTurn -.->|"type: LearningPlanStore"| planStore
  handleTurn -->|"chooseStudyStep,<br/>visibleStudySuggestion"| suggestion
  handleTurn -.->|"type: StudySuggestionStore"| suggestionStore
  handleTurn -.->|"type: Sandbox, SandboxReport"| sandbox
  handleTurn -.->|"type: ConversationStore"| conversation
  handleTurn -.->|"type: DecisionLogStore"| decisionLog
  handleTurn -.->|"type: ActivityRecorder"| activity
  handleTurn -->|"isRunErrorType, isRunOutcome"| turnTypes
  handleTurn -.->|"type: RedrawState, TurnEvent, ..."| turnTypes
```

> The Teacher's propose step gets the turn's [agent-tools](13-agent-tools.md), bound to the turn's student standing and course. Its tool calls go on its decisions as `toolTrace` (`tool_trace`); a Teacher whose tool loop ended at the 3-step cap gives no move and is recorded as a `none` decision with outcome `step_cap`, which is not a VerifyShield ruling and so has no verdict, rule or reason; a loop that stopped earlier without a move is just a quiet Teacher and is not recorded. Every decision of the turn is built through one path, with only its ending (ruled or step cap) differing. Mastery is no longer in the Teacher's context.

## What the file does, by event

| Event in the request body | Behaviour (from the code) |
|---|---|
| `open` | Settles the placement from the resume point and evidence. First visit to a module: Teacher proposes a move; if it is not a teaching move, an `explain_concept` introduction is ruled instead. Redirect, or rendered text, or nothing is stored. That first visit uses one of the student's 60 proposing turns for the Hanoi calendar day. When the day is full the module still opens, the state carries the daily-limit notice, and the Teacher is not called. The state carries the stored `learningPlan` or null. Appends no activity event. |
| `select_module`, `preview_module` | A closed or unknown module changes nothing. Otherwise returns that module's state. Only `select_module` saves the resume point. Both read the latest plan. Appends no activity event; the workspace reports `module_opened` to the student handler after a successful open. |
| `idle` | The workspace's report of three quiet minutes in Practice mode. When a plan is in force and the student has not already been checked in on since their last activity (going quiet again does not count as activity), appends one `idle_check_in` activity event and answers like a message with no student text, so the Teacher may propose `continue_plan`; otherwise only redraws. The check-in is one proposing turn and is ruled like any other move. |
| `plan_request` | The panel asks for a plan for the current module. When a plan is absent, the request uses one proposing turn and calls `Teacher.plan`. VerifyShield rules on its steps before the plan is stored. A repeat reads the existing plan. |
| `plan_start` | Agreeing to the Teacher's plan. Reads the latest plan and, while it is unagreed, appends the next revision with `agreedAt` set to the turn's clock (no stored row is rewritten). The revision keeps the trigger and decision of the plan it agrees to and writes one `plan_agreed` activity event. A module with no plan, or one already agreed, changes nothing. Calls no model and uses none of the 60. The state carries the agreed plan. |
| `select_exercise` | Saves the resume point and appends an `event` message with the exercise title. |
| `run_finished` | Records the Run result for the current exercise, keyed by the event id. A new failure supplies its observed error to the Co-learner and Teacher. When the Teacher's day is full the notice returns at once and the Co-learner analyses that failure afterwards, when its own allowance permits. Replayed events and successful or stopped Runs redraw without proposing a move. |
| `quiz_answer` | Marks the choice against the course's Quiz. Only the first answer changes the ledger, conversation event and mastery. A wrong first answer or a new wrong practice answer has a stored activity event for diagnosis and opens a Teacher turn. When the Teacher's day is full the notice returns at once and that wrong answer is analysed afterwards, when the Co-learner's allowance permits. A wrong answer in a Teacher turn can lead to a first plan. A correct answer skips analysis and can resolve earlier mistakes on the same question. A correct first answer can still open a Teacher turn when it completes a plan step. Replays of a practice event redraw without another diagnosis. |
| `submission` | Asks the sandbox to run the code with the exercise's tests. The counts in the request are ignored. A `checked` report appends one evidence row from those results, recomputes mastery and saves it, stores the code, the per-test results and `passed` or `failed`, appends an `event` message (`N/M tests passed`), then answers like a message. Answering uses one of the 60 proposing turns. At least one failed test in the checked report is this turn's mistake evidence for the VerifyShield and can lead to a first plan. When the day is full the evidence and the event message are still stored, the notice returns at once, the Teacher is not called, and a failed Submission is analysed afterwards when the Co-learner's allowance permits. Also appends one `submitted` activity event with the module, the exercise and the sandbox's pass count, never the code. A `refused` report (a disallowed import, or past 10 seconds, 512 MB or 64 KB) stores the code and the plain message, appends that message, records no evidence, and does not call the agents. Without a sandbox the turn refuses with "This submission could not be checked." |
| `message` | Stores the student message and optional quote, then asks the Teacher for one proposal. VerifyShield rules on the move, the decision log records the ruling and the turn streams the permitted Teacher text. An approved `request_plan`, a failed test, a wrong quiz answer or a concept question for which the Teacher retrieved at least one passage asks `Teacher.plan` for the first plan for the current module. The daily limit still stores the student's message and returns the notice at once when no proposing turns remain. A message that contains the student's work is analysed afterwards when the Co-learner's allowance permits. The activity log records one message event, and records an approach event too when the plan is waiting for the student's approach. A trigger on an existing plan supplies a fresh Planning brief to the Teacher, holding the plan in force's readings so a revision can keep them. The brief is recorded when a revision is accepted. |

## Co-learner analysis

The model deadline is five seconds, including analysis that runs after the notice. The Submission lookup, diagnostic activity write and analysis run write each have a one-second limit. If analysis is unavailable and the Teacher produces no approved move, the turn streams guidance about the failed check, observed Run error or chosen Quiz answer and includes matching lecturer feedback when present.

The stream emits `testing` before the Submission sandbox. While the Teacher's allowance still allows a proposing turn, a failed Submission, failed Run or wrong Quiz answer is analysed before the Teacher proposes, when the Co-learner's own allowance (`options.coLearnerAllowance`, absent in tests that are not about it) permits a model call. `answerMessage` then emits `analysing` and calls [the Co-learner's](21-co-learner.md) `analyseEvidence` with the turn's scope. The component prepares the owned Submission or diagnostic activity, checks the output through VerifyShield, records the run with the model's raw output, and writes the VerifyShield's verdict to the decision log as a `co_learner` decision (`coLearnerDecisionRecorder`; none when the model timed out or failed, or when the unique key already holds that evidence). The turn passes no Co-learner without an analysis run store, and then runs no analysis. When the Co-learner's allowance is used up, no model is called and `learning.analysisUnavailable` is set, the same marker as after a timeout; the Teacher answers without the analysis, and the fixed guidance appears when the Teacher's move is missing or blocked. After the reply, the turn writes one Teacher run (`teacherRuns`, phase `turn`) with the time from propose to the end of the reply, the tokens `teacher.takeUsage()` reports, the verdict and an outcome of `ok`, `quiet`, `step_cap` or `failed`; `ensurePlan` writes one with phase `plan`. `answering` returns the workspace to the Teacher's writing indicator. The Teacher receives checked analysis in the same turn and is the sole source of text deltas. The analysis run and Teacher decision share the turn id. A timeout, invalid result or blocked analysis leaves the Teacher with the original result and any lecturer feedback. [ADR 0014](../../../adr/0014-co-learner-diagnoses-teacher-teaches.md) [ADR 0021](../../../adr/0021-co-learner-state-is-computed-and-runs-on-its-own-allowance.md)

When the Teacher's allowance is used up, the notice is returned before the Co-learner allowance is reserved or any model is called. The failed Submission, failed Run or wrong Quiz answer is then analysed through `deferAfterReply`, on the same five-second deadline, when that reservation succeeds. A failed reservation is logged and skips the call, and the notice still stands. A limit of 0 permits none, so the notice is the whole of what the student sees, as before this change.

Chat containing Python code or a proposed answer schedules `analyseMessage` after the turn whenever the Co-learner's allowance permits, including when the Teacher stayed quiet, the reply failed, or the Teacher's day was already full. The Co-learner reads the student's message, and the next Teacher turn for that exercise can read the checked analysis. The conversation store recognises a repeated client message id and redraws using the stored conversation. This keeps one student message, one analysis and one proposing-turn charge. Background runs are ordinary `co_learner_runs` rows, so the Agents page reports them with the rest.

## Verified imports

- Runtime: `course` (`defaultCourseId`, `studyModule`, `canonicalModuleId`, roadmap helpers), `storage` (`createMemoryCourseStore`, the default when `options.courses` is not passed; `dailyProposingTurnLimit` from `daily-turn-allowance`), `sandbox` (`couldNotCheck`), `learning-pattern` (`learningPattern`), `learning-plan` (`planView`), `study-suggestion` (`chooseStudyStep`, `visibleStudySuggestion`, `studySuggestionKey`). The course is read once a turn from `options.courses` (`options.courseId`, else `defaultCourseId`), in parallel with the ledger and the resume point, and travels on the `Placement` (course, module, exercise), so every helper, the student model and `decide` read the same course. `co-learner` (`learningContext`, `planningBrief`, `planningBriefMove`), `agents` (`moveKey`, `roleTable`, `submissionCheckForResult`), `student-model` (`estimateCourse`, `standingFor`, `furthestUnlockedModuleId`, `readStoredMastery`, `saveMasteryFromEvidence`, `storedCourseEstimate`, and `createMemoryEvidenceStore`, used when no store is passed), `verify-shield` (`decide`).
- Shared: `shared/turn` supplies the turn types and the run-outcome guards. Type-only imports cover agent contracts, VerifyShield, the student model, storage, sandbox and the activity recorder. The route passes the production activity log, both daily allowances, sandbox and submission store. Turn tests use in-memory stores and a fake sandbox.
- It imports no Supabase code. The model, the stores and the options are passed in as arguments (`handleTurn(request, store, agents, options)`), which is why `turn-endpoint.test.ts` can run it with in-memory stores.

## Importers and tests

- Imported by `routes/turn.post.ts`.
- Tests: `turn-endpoint.test.ts`, `mistake-evidence.test.ts` (the Teacher's mistake claim stands only on a failed test or wrong quiz answer made in that turn, and the lecturer's feedback reaches the prompt), `daily-turn-limit.test.ts` (the 60 proposing turns), `co-learner-allowance-turn.test.ts` (the notice returns before a background analysis, chat is analysed when the Teacher did not reply, a used-up Co-learner allowance sets the unavailable marker and shows the fixed guidance, a limit of 0 does not analyse, a repeated evidence writes no second run or decision, and the analysis check is still logged with the move check off), `decision-version.test.ts` (each decision records the code version and course history entry the turn was given), `quiz-answer.test.ts`, `wrong-quiz-brings-agents.test.ts`, `move-contract.test.ts`, `prompt-hardening.test.ts`, `real-language-model.test.ts`, `admin-handler.test.ts`, `stored-mastery-turn.test.ts` (the stored copy is what the response shows, and new evidence is what changes it), `sandbox-submission.test.ts` (a forged browser pass does not move mastery; a refusal records no pass; a pass won by code the old checks flagged is still a pass, with no mistake to explain), `learning-pattern-turn.test.ts` (the pattern reaches the Teacher's prompt and the decisions, and the student sees plain words, mastery is untouched) — all call `handleTurn` with in-memory stores. `study-suggestion-turn.test.ts` and `study-suggestion-agents.test.ts` cover the study suggestion through `handleTurn`. `learning-plan-turn.test.ts` covers the plan: proposed once per module, agreed as a new revision, kept across a reload, mastery untouched, opening and previews never propose, signs and requests can produce a first plan, and VerifyShield allows a review step for a weak spot.

## Notes

- Each turn reads the current course threshold and uses the resulting standing for the roadmap, the stored copy and VerifyShield. Mastery comes from `options.mastery` (ADR 0008): a submission or a quiz answer recomputes it from the ledger and saves it, and every other turn reads the stored rows, rebuilding them from the ledger first when the student has no row for a module of the course. Without `options.mastery` the turn estimates from the ledger on every request, as before the table existed. The server records newly opened modules in `module_unlocks`. Decisions log the stored numbers and the threshold used on that turn. When `options.codeVersion` or `options.courseHistoryId` is passed, every decision of the turn records both (null when that one was left out). The route passes `currentCodeVersion()` from `server/code-version.ts` (`CODE_VERSION`, else `VERCEL_GIT_COMMIT_SHA`, else the git commit, else `unknown`). The database sets the course history entry on insert: the latest `course_history` row for the course. It also sets the hashes.
- An explicit quiz practice answer sends `practiceEventId`. It is available after a wrong first answer and is marked against the same question. It updates unresolved mistakes through activity and keeps the first result for mastery. A repeated request with the same event id keeps one activity row.
- A proposing turn is reserved before any agent is called, one per student per Hanoi calendar day (`Asia/Ho_Chi_Minh`), from `options.now` or the real clock. Choosing a module or exercise, a right quiz answer, a repeated quiz answer and a later visit do not reserve one. The next calendar day starts again at midnight, and one student's full day leaves every other student untouched. The reservation is `options.dailyTurns.take`; the Supabase version does it in one statement so two requests cannot both take the last turn. A Co-learner model call is reserved the same way, on its own kind, by `options.coLearnerAllowance.take` (`dailyCoLearnerCallLimit`, 100). The next calendar day starts that count again too. A limit of 0 reserves nothing.
- The Teacher's context carries the exercise's tests with the lecturer's feedback, and the prompt shows a test's feedback only when that test failed in the submission in hand; a quiz result carries the feedback on the chosen answer. `failedTest` is true only when the checked report the student just submitted holds a failed test, and `wrongQuizAnswer` only when the answer stored this turn was wrong, so earlier work and a Co-learner diagnosis alone cannot make an `explain_mistake` claim stand.
- Each turn that calls an agent asks the Co-learner for the Learning context, including the student's [learning pattern](16-learning-pattern.md) from their records in the course (evidence, submissions, every quiz answer, the activity log, the decision log and the course's exercises). The Teacher reads the pattern through `TeacherContext.learning` and its prompt names it. Every decision the turn records carries the turn's module id and the pattern snapshot the Teacher saw (`module_id`, `learning_pattern` on `decisions`). The returned state carries the weak spots in plain words (each spot's module name, its count of unresolved mistakes and the title or prompt of each exercise or question they sit on) as `weakSpots`, and the same as structured cards (`moduleId`, `moduleName`, `count`, `targets`) as `weakSpotCards` for the Weak spots layout. The pattern never changes mastery or an unlock.
- The turn state carries the student's progress panel: `weakSpots` in plain words and `progress.completedExercises`, the exercises the pattern shows as passed, each with the verified attempts it took, named from the course in course order. Both come from the pattern the turn already computed, so they match the evidence ledger and the decision snapshot, and neither carries a review signal or an activity event. A weak spot is a module with two or more unresolved mistakes; the student's sentence gives the count, never the rule.
- The [study suggestion](18-study-suggestion.md) is read on every redraw from `options.activity` (the student's log for this course) and `options.studySuggestions` (what they dismissed); without `activity` there is none. The redraw carries the visible suggestion or null, a module preview carries none, and the `dismiss_study_suggestion` event dismisses the step the rules choose now (the key must match) and redraws. The step also goes into `TeacherContext.studySuggestion` and `TurnSnapshot.studyStepModuleId`. It records nothing, writes no evidence and changes no mastery. The page asks for the `open` redraw after activity reports that do not redraw.
- The [learning plan](17-learning-plan.md) is asked for when `options.plans` is wired and the current module has no plan in force. The Co-learner builds and records the Planning brief before the separate call to `Teacher.plan`. The Teacher can cite its findings in plan steps. VerifyShield holds the plan to one to five steps for the current module and uses `planTargets` and `moduleWeakSpot` to check them. A `review_mistakes` step is available for a weak spot, and the `repeated_mistakes` trigger persists until a revision reviews the mistakes. A plan request from the panel reserves one of the student's 60 proposing turns. A plan proposed within a Teacher reply uses that reply's existing reservation. A proposal changes no mastery. Start appends `agreedAt` in the next revision.

- Render text is streamed straight from the model to the student. In this file there is no check of the rendered text, only of the proposed move. See the note in [server/03-verify-shield.md](03-verify-shield.md).
- If a model call fails, the student sees a fixed fallback message and the server logs the cause with `console.error`.
