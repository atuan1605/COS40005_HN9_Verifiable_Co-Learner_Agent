# Component: turn

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

`web/server/turn/`, the turn handler. `handle-turn.ts` runs one turn: it reads the student's standing, asks the Teacher
for a move, has the VerifyShield rule on them, renders text for approved moves, stores the conversation and
returns the screen state. `code-findings.ts` answers one question about a submission: does the code show the module's
declared misconception? Part of [server/00-overview.md](00-overview.md).

Legend: solid = runtime import, dashed = type-only import. Blue = this component, grey = other components.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  turnRoute["<b>routes/turn.post.ts</b>"]:::near
  handleTurn["<b>turn/handle-turn.ts</b><br/>handleTurn, streamTurn,<br/>studentIdForTurn"]:::comp
  codeFindings["<b>turn/code-findings.ts</b><br/>showsCodeMisconception"]:::comp

  shield["<b>verify-shield/index.ts</b>"]:::near
  course["<b>course/index.ts</b>"]:::near
  agents["<b>agents/index.ts</b>"]:::near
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
  handleTurn -->|"showsCodeMisconception"| codeFindings
  handleTurn -->|"decide"| shield
  handleTurn -->|"defaultCourseId, studyModule,<br/>canonicalModuleId, presentedRoadmap,<br/>redirectText, ..."| course
  handleTurn -->|"moveKey, roleTable"| agents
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
  handleTurn -->|"formerAssistantRole"| turnTypes
  handleTurn -.->|"type: RedrawState, TurnEvent, ..."| turnTypes
```

> The Teacher's propose step gets the turn's [agent-tools](13-agent-tools.md), bound to the turn's student standing and course. Its tool calls go on its decisions as `toolTrace` (`tool_trace`); a Teacher whose tool loop ended at the 3-step cap gives no move and is recorded as a `none` decision with outcome `step_cap`, which is not a VerifyShield ruling and so has no verdict, rule or reason; a loop that stopped earlier without a move is just a quiet Teacher and is not recorded. Every decision of the turn is built through one path, with only its ending (ruled or step cap) differing. Mastery is no longer in the Teacher's context.

## What the file does, by event

| Event in the request body | Behaviour (from the code) |
|---|---|
| `open` | Settles the placement from the resume point and evidence. First visit to a module: Teacher proposes a move; if it is not a teaching move, an `explain_concept` introduction is ruled instead. Redirect, or rendered text, or nothing is stored. That first visit uses one of the student's 60 proposing turns for the Hanoi calendar day. When the day is full the module still opens, the state carries the daily-limit notice, and the Teacher is not called. When a plan store is wired, the Teacher is then asked for a plan for that module (`Teacher.plan`) if none is in force; the proposal is ruled by the VerifyShield and only a `propose_plan` whose steps survive is stored, as revision 1. The state carries `learningPlan`. Appends no activity event. |
| `select_module`, `preview_module` | A closed or unknown module changes nothing. Otherwise returns that module's state. Only `select_module` saves the resume point. `select_module` also asks for a plan when none is in force, as `open` does; a preview only reads the latest plan and never proposes or writes one. Appends no activity event; the workspace reports `module_opened` to the student handler after a successful open. |
| `idle` | The workspace's report of three quiet minutes in Practice mode. When a plan is in force and the student has not already been checked in on since their last activity (going quiet again does not count as activity), appends one `idle_check_in` activity event and answers like a message with no student text, so the Teacher may propose `continue_plan`; otherwise only redraws. The check-in is one proposing turn and is ruled like any other move. |
| `plan_start` | Agreeing to the Teacher's plan. Reads the latest plan and, while it is unagreed, appends the next revision with `agreedAt` set to the turn's clock (no stored row is rewritten). The revision keeps the trigger and decision of the plan it agrees to and writes one `plan_agreed` activity event. A module with no plan, or one already agreed, changes nothing. Calls no model and uses none of the 60. The state carries the agreed plan. |
| `select_exercise` | Saves the resume point and appends an `event` message with the exercise title. |
| `quiz_answer` | Marks the chosen option against the module's quiz on the server. The first answer to a question is written to the `quiz_answers` ledger and an `event` message (`Quiz N: chose B, wrong`) is appended; a later answer to the same question changes neither. The turn recomputes mastery from the merged ledger, saves that new number, and returns the updated roadmap. A wrong first answer, or a right one that finishes a step of the plan in force, then starts an agent turn, as a failed submission does, and that turn uses one of the 60; a right answer, and a repeat of an answered question, calls no model and uses none. When the day is full the answer is still stored and no agent is called. The working area carries each question's result (the correct choice and explanation) only once answered; the lecturer's feedback on the chosen choice stays server-side, in the Teacher's context. A wrong first answer stored this turn is the turn's own mistake evidence for the VerifyShield. The first stored answer also appends one `quiz_answered` activity event; a repeat appends one only when it changes the question's answer (a stored wrong answer put right, or a stored right answer undone), carrying `repeat: true`, which is the only record of that change, since the ledger keeps the first answer and repeated retries append nothing. That event is not evidence. |
| `submission` | Asks the sandbox to run the code with the exercise's tests. The counts in the request are ignored. A `checked` report appends one evidence row from those results, recomputes mastery and saves it, stores the code, the per-test results, the findings (`code-findings.ts` run against the module's declared `codeMisconception`) and `passed` or `failed`, appends an `event` message (`N/M tests passed`), then answers like a message. Answering uses one of the 60 proposing turns. At least one failed test in the checked report is this turn's mistake evidence for the VerifyShield; earlier submissions never are. When the day is full the evidence and the event message are still stored, and no agent is called. Also appends one `submitted` activity event with the module, the exercise and the sandbox's pass count, never the code. A `refused` report (a disallowed import, or past 10 seconds, 512 MB or 64 KB) stores the code, the findings its text shows and the plain message, appends that message, records no evidence, and does not call the agents. Without a sandbox the turn refuses with "This submission could not be checked." |
| `message` | Stores the student message and optional quote, then asks the Teacher for one proposal. VerifyShield rules on the move, the decision log records the ruling and the turn streams the permitted Teacher text. The daily limit still stores the student's message and returns a notice when no proposing turns remain. The activity log records one message event, and records an approach event too when the plan is waiting for the student's approach. |

## Submission analysis

The model deadline is five seconds. Reads and the audit write each have a one-second limit. If analysis is unavailable and the Teacher produces no approved move, the turn streams a short reminder anchored to the first failed check and includes its lecturer feedback when present.

The stream emits `progress` with `testing` before the sandbox. When a stored failed Submission is within the daily allowance, `answerMessage` emits `analysing` and calls `analyseSubmission`. That helper reads the owned Submission, passes the matching failed checks and lecturer feedback to the Co-learner, checks the result through VerifyShield and records the run. `answering` returns the workspace to the Teacher's writing indicator. The Teacher receives checked analysis within the same turn and is the sole source of text deltas. The run and the Teacher decision share the turn id. A pass skips analysis. A timeout, invalid result or blocked analysis leaves the Teacher with the original checked evidence and feedback. [ADR 0014](../../../adr/0014-co-learner-diagnoses-teacher-teaches.md)

## Verified imports

- Runtime: `course` (`defaultCourseId`, `studyModule`, `canonicalModuleId`, roadmap helpers), `./code-findings` (`showsCodeMisconception`), `storage` (`createMemoryCourseStore`, the default when `options.courses` is not passed; `dailyProposingTurnLimit` from `daily-turn-allowance`), `sandbox` (`couldNotCheck`), `learning-pattern` (`learningPattern`), `learning-plan` (`planView`), `study-suggestion` (`chooseStudyStep`, `visibleStudySuggestion`, `studySuggestionKey`). The course is read once a turn from `options.courses` (`options.courseId`, else `defaultCourseId`), in parallel with the ledger and the resume point, and travels on the `Placement` (course, module, exercise), so every helper, the student model and `decide` read the same course; `agents` (`moveKey`, `roleTable`), `student-model` (`estimateCourse`, `standingFor`, `furthestUnlockedModuleId`, `readStoredMastery`, `saveMasteryFromEvidence`, `storedCourseEstimate`, and `createMemoryEvidenceStore`, used when no store is passed), `verify-shield` (`decide`).
- Shared: `shared/turn` supplies the historical Mai label and the turn types. Type-only imports cover agent contracts, VerifyShield, the student model, storage, sandbox and the activity recorder. The route passes the production activity log, daily allowance, sandbox and submission store. Turn tests use in-memory stores and a fake sandbox.
- It imports no Supabase code. The model, the stores and the options are passed in as arguments (`handleTurn(request, store, agents, options)`), which is why `turn-endpoint.test.ts` can run it with in-memory stores.

## Importers and tests

- Imported by `routes/turn.post.ts`.
- Tests: `turn-endpoint.test.ts`, `code-findings.test.ts` (each module's declared checks, and the reference solutions), `mistake-evidence.test.ts` (the Teacher's mistake claim stands only on a failed test or wrong quiz answer made in that turn, and the lecturer's feedback reaches the prompt), `daily-turn-limit.test.ts` (the 60 proposing turns), `decision-version.test.ts` (each decision records the code version and course history entry the turn was given), `quiz-answer.test.ts`, `wrong-quiz-brings-agents.test.ts`, `move-contract.test.ts`, `prompt-hardening.test.ts`, `real-language-model.test.ts`, `admin-handler.test.ts`, `stored-mastery-turn.test.ts` (the stored copy is what the response shows, and new evidence is what changes it), `sandbox-submission.test.ts` (a forged browser pass does not move mastery; a refusal records no pass; findings are stored with the submission), `learning-pattern-turn.test.ts` (the pattern reaches the Teacher's prompt and the decisions, and the student sees plain words, mastery is untouched) — all call `handleTurn` with in-memory stores. `study-suggestion-turn.test.ts` and `study-suggestion-agents.test.ts` cover the study suggestion through `handleTurn`. `learning-plan-turn.test.ts` covers the plan: proposed once per module, agreed as a new revision, kept across a reload, mastery untouched, previews never propose, the decision is logged, and a module the pattern calls a weak spot opens with the review step while one that is not has it dropped.

## Notes

- Each turn reads the current course threshold and uses the resulting standing for the roadmap, the stored copy and VerifyShield. Mastery comes from `options.mastery` (ADR 0008): a submission or a quiz answer recomputes it from the ledger and saves it, and every other turn reads the stored rows, rebuilding them from the ledger first when the student has no row for a module of the course. Without `options.mastery` the turn estimates from the ledger on every request, as before the table existed. The server records newly opened modules in `module_unlocks`. Decisions log the stored numbers and the threshold used on that turn. When `options.codeVersion` or `options.courseHistoryId` is passed, every decision of the turn records both (null when that one was left out). The route passes `currentCodeVersion()` from `server/code-version.ts` (`CODE_VERSION`, else `VERCEL_GIT_COMMIT_SHA`, else the git commit, else `unknown`). The database sets the course history entry on insert: the latest `course_history` row for the course. It also sets the hashes.
- An explicit quiz practice answer sends `practiceEventId`. It is available after a wrong first answer and is marked against the same question. It updates unresolved mistakes through activity and keeps the first result for mastery. A repeated request with the same event id keeps one activity row.
- A proposing turn is reserved before any agent is called, one per student per Hanoi calendar day (`Asia/Ho_Chi_Minh`), from `options.now` or the real clock. Choosing a module or exercise, a right quiz answer, a repeated quiz answer and a later visit do not reserve one. The next calendar day starts again at midnight, and one student's full day leaves every other student untouched. The reservation is `options.dailyTurns.take`; the Supabase version does it in one statement so two requests cannot both take the last turn.
- The Teacher's context carries `codeFindings`, the misconceptions the student's latest submitted code shows (or the submission in hand). On a submission turn the findings are read from the code in hand; on any other turn they come from the latest stored submission for the placed exercise (`SubmissionStore.latestForExercise`) or from the submission already in hand, when there is one. The VerifyShield does not rule on them: `failedTest` is true only when the checked report the student just submitted holds a failed test, and `wrongQuizAnswer` only when the answer stored this turn was wrong, so earlier work and the Deskmate's diagnosis cannot make an `explain_mistake` claim stand.
- `code-findings.ts` reads text, not a Python parse tree: it strips comments, blanks string contents, and matches the checks the module's spec declares (`unquoted_text`, `text_plus_number`, `separate_branches`, `accumulator_reset`, `sum_instead_of_loop`, `index_from_one`). Each check is narrow on purpose, and `code-findings.test.ts` checks that every module's reference solutions yield no finding.
- Each turn that calls an agent also computes the student's [learning pattern](16-learning-pattern.md) from their records in the course (evidence, submissions and their findings, every quiz answer, the activity log, the decision log and the course's exercises). The Teacher's context carries the whole pattern and its prompt names it. Every decision the turn records carries the turn's module id and the pattern snapshot the Teacher saw (`module_id`, `learning_pattern` on `decisions`). The returned state carries the weak spots in plain words (each spot's module name, its count of unresolved mistakes and the title or prompt of each exercise or question they sit on) as `weakSpots`. The pattern never changes mastery or an unlock.
- The turn state carries the student's progress panel: `weakSpots` in plain words and `progress.completedExercises`, the exercises the pattern shows as passed, each with the verified attempts it took, named from the course in course order. Both come from the pattern the turn already computed, so they match the evidence ledger and the decision snapshot, and neither carries a review signal or an activity event. A weak spot is a module with two or more unresolved mistakes; the student's sentence gives the count, never the rule.
- The [study suggestion](18-study-suggestion.md) is read on every redraw from `options.activity` (the student's log for this course) and `options.studySuggestions` (what they dismissed); without `activity` there is none. The redraw carries the visible suggestion or null, a module preview carries none, and the `dismiss_study_suggestion` event dismisses the step the rules choose now (the key must match) and redraws. The step also goes into `TeacherContext.studySuggestion` and `TurnSnapshot.studyStepModuleId`. It records nothing, writes no evidence and changes no mastery. The page asks for the `open` redraw after activity reports that do not redraw.
- The [learning plan](17-learning-plan.md) is asked for only when `options.plans` is wired, on `open` and `select_module` while no plan is in force. The Teacher's plan call is separate from its everyday proposing: its own instructions (`teacherPlanInstructions`) and prompt (`teacherPlanPrompt`), listing the module's exercises, quiz questions and misconceptions. The VerifyShield holds it to one to five steps, each pointing at that module (a misconception step only for a misconception the pattern has seen, and a `review_mistakes` step only while the pattern calls the module a weak spot); the turn stores only what the rules let through, and the turn snapshot carries `planTargets`, `seenMisconceptionIds` and `moduleWeakSpot` for those rules. The plan's records carry whether the module is a weak spot, so the turn raises the `repeated_mistakes` trigger until a revision reviews the mistakes. A plan proposal is not a proposing turn: it uses none of the 60, appends no activity event, and changes no mastery: proposing writes only the plan revision, and Start appends `agreedAt` as the next revision.

- Render text is streamed straight from the model to the student. In this file there is no check of the rendered text, only of the proposed move. See the note in [server/03-verify-shield.md](03-verify-shield.md).
- If a model call fails, the student sees a fixed fallback message and the server logs the cause with `console.error`.
