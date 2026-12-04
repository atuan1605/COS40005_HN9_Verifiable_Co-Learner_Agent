# Component: co-learner

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

`web/server/co-learner/`, the Co-learner. It builds the Learning context for a turn, turns this turn's evidence into
a checked Mistake analysis, checks a chat message in the background after the reply, builds the Planning brief,
chooses the Support sign for an idle check-in, reports the check-ins the turn recorded, and reads the turn's
mastery snapshot for the Teacher's tool.
Everything outside the folder goes through `index.ts`, so each operation can be driven with no Teacher and no turn
handler. Part of [server/00-overview.md](00-overview.md).

Legend: solid = runtime import, dashed = type-only import. Blue = this component, grey = other components.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  handleTurn["<b>turn/handle-turn.ts</b>"]:::near
  staffReview["<b>staff-review/handle-staff-review.ts</b>"]:::near
  configured["<b>agents/configured-agents.ts</b>"]:::near
  contexts["<b>agents/contexts.ts</b>"]:::near
  decide["<b>verify-shield/decide.ts</b>"]:::near
  shield["<b>verify-shield/index.ts</b>"]:::near
  agentsIndex["<b>agents/index.ts</b>"]:::near
  submissionStore["<b>storage/submission-store.ts</b>"]:::near
  runStore["<b>storage/mistake-analysis-store.ts</b>"]:::near
  stateSources["<b>storage/learning-state-source-store.ts</b>"]:::near
  quizStore["<b>storage/quiz-answer-store.ts</b>"]:::near
  gather["<b>learning-pattern/gather.ts</b>"]:::near
  pattern["<b>learning-pattern/index.ts</b>"]:::near
  course["<b>course/index.ts</b>"]:::near
  lm["<b>language-model/index.ts</b>"]:::near
  bounded["<b>bounded-call.ts</b>"]:::near
  errorKind["<b>shared/error-kind.ts</b>"]:::near

  subgraph coLearner["co-learner"]
    direction TB
    index["<b>index.ts</b><br/>the interface"]:::comp
    learner["<b>co-learner.ts</b><br/>createCoLearner"]:::comp
    analyse["<b>analyse.ts</b><br/>prepare, bounded model call,<br/>check, run log, decision"]:::comp
    request["<b>analysis-request.ts</b><br/>CoLearnerContext, AnalysisModel,<br/>analysisRequest"]:::comp
    brief["<b>planning-brief.ts</b><br/>Planning brief: findings<br/>and the records they rest on"]:::comp
    learning["<b>learning-context.ts</b><br/>Learning context:<br/>v1 fields and Recurring mistakes"]:::comp
    version["<b>state-version.ts</b><br/>equality-only State version"]:::comp
    scope["<b>scope.ts</b><br/>CoLearnerScope"]:::comp
    mastery["<b>read-mastery.ts</b><br/>Read-only mastery snapshot"]:::comp
    sign["<b>support-sign.ts</b><br/>Support sign and check-in report:<br/>fixed rules, no model call"]:::comp
    event["<b>learning-event.ts</b><br/>LearningEvent envelope,<br/>EventQueue port, memory queue"]:::comp
    sqs["<b>sqs-event-queue.ts</b><br/>EventQueue on SQS"]:::comp
  end
  sqsSdk["<b>@aws-sdk/client-sqs</b>"]:::near
  cwSdk["<b>@aws-sdk/client-cloudwatch</b>"]:::near

  handleTurn -->|"learningContext, planningBrief,<br/>planningBriefMove, readMastery,<br/>supportSign, recordedSign"| index
  staffReview -->|"checkInReport"| index
  configured -->|"createCoLearner, analysisRequest"| index
  index --> learner
  index --> analyse
  index --> request
  index --> brief
  index --> learning
  index --> mastery
  index --> sign
  index --> event
  index --> sqs
  sqs -->|"SendMessage, GetQueueAttributes,<br/>StartMessageMoveTask"| sqsSdk
  sqs -->|"GetMetricData: oldest age"| cwSdk
  sqs -.->|"type: EventQueue"| event
  learner --> mastery
  mastery -->|"roadmapForStanding"| course
  index -.-> scope
  learner --> analyse
  learning -->|"gatherLearningRecords"| gather
  learning -->|"readCheckedChat"| runStore
  learning -->|"callWithin"| bounded
  learning -->|"errorKinds"| errorKind
  learning -.->|"type: AnsweredQuizResult"| agentsIndex
  learning -.->|"type: QuizAnswerRow"| quizStore
  learning -.->|"types: Course, StudyModule"| course
  learning -->|"learningPattern,<br/>weakSpotFailures"| pattern
  learning -->|"stateVersion"| version
  learning -.->|"type: LearningStateSourceStore"| stateSources
  learning -.->|"type: PlanningBrief"| brief
  configured -.->|"type: CoLearner"| index
  handleTurn -.->|"types: ActivityAnalysis, ChatAnalysis,<br/>CoLearner, PlanningBrief, BriefModule"| index
  contexts -.->|"type: PlanningBrief"| index
  analyse -->|"checkMistakeAnalysis"| shield
  analyse -->|"submissionCheckForResult"| agentsIndex
  request -->|"asData, dataRule"| agentsIndex
  analyse -.->|"types: SubmissionStore"| submissionStore
  analyse -.->|"types: MistakeAnalysisRun,<br/>MistakeAnalysisStore"| runStore
  analyse -.->|"types: ModelTokenUsage,<br/>StructuredModelResult"| lm

  style coLearner fill:none,stroke:#8b949e,stroke-dasharray:5 4
```

## Interface (`index.ts`)

| Export | Kind | What it is for |
|---|---|---|
| `createCoLearner({ analyse, analysisRuns, submissions? })` | function | Builds the component. `analyse` is the model call, `analysisRuns` the run log, `submissions` the store the Submission evidence is read from. |
| `CoLearner` | type | `learningContext(scope, input)`, `readMastery(scope, input)`, `analyseEvidence(scope, evidence, request)` and `analyseMessage(scope, message, request)`. |
| `readMastery(scope, input)` | function | Reads the server-bound student's mastery snapshot in the turn's course. Also available without an analysis model. |
| `MasteryReadInput`, `MasteryRead` | types | Server-bound owner, course and standing, and the modules, threshold and maximum returned to the Teacher's tool. |
| `learningContext(scope, input)` | function | The Learning context for a turn, built from the student's records each time it is called. |
| `learningContextVersion` | constant | The contract version the Teacher's side reads; 1 today. |
| `LearningContext`, `LearningContextInput` | types | The version 1 fields, and the course, stores and this-turn records they join. |
| `RecurringMistake`, `RecurringMistakeStanding` | types | One kind of Mistake record seen at least twice in a module, and its verified, provisional or resolved standing. |
| `analyseEvidence`, `analyseMessage` | functions | The same two analysis operations, unbound, for callers that hold the dependencies themselves. |
| `AnalysisModel` | type | `(context, signal) => Promise<StructuredModelResult>`. A real model is wired to it by `analysisRequest`; tests script it. |
| `analysisRequest(context)` | function | The instructions, prompt and schema for one context: the mistake schema, or the chat schema for a student message or an Editor snapshot. |
| `CoLearnerContext` | type | What the model reads: the evidence reference, the module's weak-spot count, and the Submission, Run, Quiz answer, student message or Editor snapshot. |
| `CoLearnerScope` | type | `{ studentId, courseId, moduleId, exercise }`, bound by the server once a turn. No model chooses it. |
| `EvidenceAnalysis` | type | A failed Submission (by id), or the failed Run, wrong Quiz answer or accepted Editor snapshot the turn stored as diagnostic activity. |
| `SnapshotAnalysis` | type | An accepted Editor snapshot's activity event and the draft code, which is used for this call only and never stored. |
| `ChatAnalysis` | type | The student's own message, its evidence and the time it was written. |
| `AnalysisDependencies`, `AnalysisRequest`, `ActivityAnalysis` | types | Wiring and the per-call turn id, weak-spot count and decision recorder. |
| `planningBrief(input)` | function | The brief for the unlocked modules, built from the student's verified records. Pure. |
| `buildPlanningBrief(input)` | function | The same builder for any set of unlocked modules. Pure. |
| `PlanningBrief`, `BriefFinding`, `BriefModule`, `PlanningBriefInput` | types | The brief and what it is built from. |
| `planningBriefMove` | constant | The move name the decision log records for a brief. |
| `supportSign(input)` | function | The Support sign for an idle check-in: a failure run, else an unused verified Recurring mistake, else a plan in force. Pure. |
| `recordedSign(sign)` | function | The stored form of a sign for the `idle_check_in` activity payload. Pure. |
| `SupportSign`, `SupportSignInput`, `RecurringSignal` | types | The sign kinds and what the choice is made from: the student's runs, the plan in force and the verified Recurring mistakes in the current module. |
| `LearningEvent`, `learningEventSchemaVersion`, `parseLearningEvent(body)` | type, constant, function | The Learning event envelope (ADR 0025): `id`, `kind` (`evidence` or `message`), student, course, module and exercise ids, `evidenceRef`, `turnId`, `stateVersion`, `schemaVersion` 1, `createdAt`. References only, never message, code or editor content. `parseLearningEvent` returns null for a body it cannot read, an unknown schema version included. |
| `EventQueue`, `LearningEventQueueStats` | types | The port: `send(event)`, `stats()` (depth, oldest age, dead letters) and `redrive()`. |
| `createMemoryEventQueue()`, `createSqsEventQueue(config)` | functions | The in-memory adapter for tests, and the SQS adapter for the deployed server. |
| `checkInReport(events)` | function | Delivered, silent and stale check-ins and their usefulness rate, from the student's activity rows. Pure; nothing is stored. |

## Operations

**Read mastery** takes the scope and the stored standing already prepared by the evidence-only student model
for this turn. It checks that the snapshot's student and course match the scope, then returns each module in
that course with its id, name, state and mastery, the course threshold and a maximum of 1.0. This is a read-only
operation: it calls no model, reads no additional stores and writes nothing. The turn binds the Teacher's
`get_student_mastery` tool to it, including when no analysis model is configured. The Teacher still chooses
whether to call the tool. The student model retains all computation and storage of mastery and unlocks.

**Learning context for a turn** returns everything the Teacher should be told about the student's records, as
contract version 1: an optional State version; the whole-course learning pattern; up to three recent checked analyses of the student's messages
on this exercise, newest first; the module's earlier answered Quiz questions in the Teacher's answered-quiz shape,
each with its question id so the Teacher matches them to the course by id, never by prompt text; the optional
`weakSpotFailures`, each unresolved failure behind a weak spot tagged `verified` (a failed Submission or wrong Quiz
answer) or `provisional` (a failed Run or a checked student message), which the propose prompt names, wording a
provisional failure as a possibility and not a diagnosis; the render, plan and reading prompts do not; optional
`recurringMistakes`, one for each module and Mistake-record kind seen at least twice, carrying that kind, the
module, the exercises and quiz questions it spans, every Mistake record id, the first and last time seen, and a
standing; this turn's Mistake analysis, or an unavailable marker; and the Planning brief when the turn writes one.
The first and last time seen, and whether a pass is later, use the evidence time when the other records still
have it: the Submission's time, the message's time, or the activity event's time. The row's stored time is the
fallback, because a chat record is inserted after the reply. A right practice answer on the quiz ledger counts
even when its activity row was not stored. `mistakeRecords` is a method on the analysis store the turn passes,
not a separate import.
Standing is fixed rules: `verified` when at least one record is a Submission or Quiz answer, otherwise
`provisional`, and `resolved` once every target it spans has a later passing Submission or right Quiz answer. It
does not change mastery, weak spots or unlocks. The propose prompt lists each one with that standing: a provisional
item is a possibility, not a diagnosis, and a resolved item is not a current difficulty. When the unavailable
marker is set, that prompt says nothing about them. It reads the
records at the start of the turn, with no cache, and takes the scope the server bound, so no
model chooses the student, course, module or exercise. The chat message analysed this turn and the Quiz question
answered this turn are left out of the earlier records, and each caller merges this turn's answer on the Teacher's
side. A failed read of the learning pattern or the Quiz answers fails the turn: an empty pattern is never
substituted. The earlier message analyses fall back to none after their one-second read limit. The Recurring
mistakes read has the same limit: a failed or slow read sets `recurringMistakes` empty and
`recurringMistakesUnavailable`, and the turn continues. Adding an optional
field keeps version 1; removing, renaming or changing a field's meaning bumps the version and needs an adapter.

### Learning context, version 1

| Field | Present | When the read fails |
|---|---|---|
| `contractVersion` | Always `1` | Not a read. |
| `stateVersion` | Optional | Absent when the caller passes no source store. A failed source read fails the turn. A watermark that changes during the read retries the whole context up to three times, then fails the turn. Compared only for equality. No Teacher prompt shows it. |
| `learningPattern` | Required | A failed read fails the turn. An empty pattern is never substituted. |
| `earlierMessageAnalyses` | Required, possibly empty | A failed or slow read, limited to one second, falls back to none. The turn continues. |
| `weakSpotFailures` | Optional. Provenance of each unresolved failure behind a weak spot: `verified` or `provisional` | The same read as the learning pattern, so that failure fails the turn. There is no separate unavailable marker. The propose prompt lists each failure; a provisional one is worded "a possibility, not a diagnosis". Render, plan and reading prompts omit the list. |
| `earlierQuizAnswers` | Required, possibly empty | A failed quiz-answer read fails the turn. Matched to the course by question id. |
| `mistakeAnalysis` | Required, nullable | The caller joins it after the read. Null when this turn produced none. |
| `analysisUnavailable` | Required | The caller sets it when analysis timed out, failed, was blocked, or the Co-learner's allowance is used up. The Teacher answers without the analysis. |
| `planningBrief` | Required, nullable | The caller joins it. Null when the turn writes none. |
| `recurringMistakes` | Optional | Empty when the student has none, and empty when the read is unavailable. When the marker below is false, the propose prompt lists each one with its standing, or `none` when the list is empty. A provisional one uses the same possibility wording. A resolved one is worded "not a current difficulty". |
| `recurringMistakesUnavailable` | Optional | True when the Mistake-record read fails or passes one second. The propose prompt then says nothing about Recurring mistakes, and the propose instructions tell the Teacher not to state any. The turn continues. A failed learning-pattern read still fails the turn. |

**Analyse evidence** runs on a failed Submission, a failed Run, a wrong first or practice Quiz answer, or an accepted
Editor snapshot. The turn calls it only when the Co-learner's own daily allowance still allows a model call: before the
Teacher proposes, or in the background after the notice when the Teacher's allowance is used up. A used-up Co-learner
allowance makes no call; the turn sets the same unavailable marker as a timeout. Preparation refuses evidence that does
not belong to the scope: a Submission read from another student's row, or activity whose student, course, module or
exercise differs, returns null without calling the model. An Editor snapshot carries its draft code only for this call:
the workspace sends it with the accepted snapshot, the turn hands it over in memory, and no store or run row keeps it
(ADR 0022). Its evidence reference is the event id the turn wrote into the snapshot's activity payload, so the run's
records stay provisional like a Run's. Otherwise the model gets five seconds; the VerifyShield's
`checkMistakeAnalysis` then runs whether or not the move check is switched off, and turns the output into allow,
trim or block against the same evidence. The run row is written first (one second). A duplicate on the unique key
`(student, course, source, evidence)` stores nothing more and writes no decision; the accepted analysis is still
returned, so a repeat does not become the unavailable marker. Otherwise the decision recorder
writes the ruling, including when the run write timed out or failed, and that write is awaited without a bound. A
run is `ok` when the verdict accepts an analysis, `blocked` when there is no verdict or it accepts nothing, and
`timeout` when the model missed the deadline; only the first two carry a verdict, and a timeout or failed model
call writes no decision. The accepted analysis, or null, is returned. A run started after the notice is the same
row the Agents page reads.

**Learning events.** While the administrator's Asynchronous Co-learner switch is on, the turn sends a failed
Submission and a checked chat message to the `EventQueue` instead of calling the two operations above, and the
`colearner-worker` Lambda runs the same operation later through `processLearningEvents` (in the turn component).
Run, Quiz answer and Editor snapshot evidence carries what it analyses with it, so it stays in the turn. The
allowance is taken in the turn before sending, so a redelivered event is not charged again; the run store's
duplicate result keeps one run and one decision per evidence.
The worker's requests set `throwOnStorageFailure` on `AnalysisRequest`: a Submission that cannot be read, or a run
that cannot be stored, throws before any decision is written, so SQS delivers the event again; in the turn the same
failures return null as before. A model timeout or a blocked analysis is a stored run either way and is never retried.

**Analyse a message after the reply** runs for a chat message that carries Python code or a proposed answer,
whenever the Co-learner's allowance permits, including when the Teacher did not reply. It uses the same bounded
call and check, with the chat schema, which may hold no mistakes; a result with no observations is blocked like
any other. Its target is the student message, so the next Teacher turn on the exercise can read the accepted
analysis.

**Planning brief** is a pure function of the student's verified records across every unlocked module: weak spots,
wrong Quiz answers, mastery below the course threshold, approaches written but not tried, and this turn's retrieved
passages, or the readings of the plan in force. It makes one finding per record, a mistake winning over another
finding on the same record, and lists every record it read. It calls no model and writes nothing. The turn builds and
records it before the Teacher plans and before a turn that may revise the plan; its findings are what a plan step's
reason may quote, and what a materials step's reading may name.

**Support sign** is a pure choice of what an idle check-in is about, made by fixed rules with no model call. A run
of three verified failures on one exercise, or on one Quiz question, wins first (the course's
`failuresBeforeRevision`, not yet spent by an earlier check-in); then an unused verified Recurring mistake in the
current module; then a plan in force. A Recurring mistake feeds the choice only when its standing is `verified` and
it belongs to the module being worked in: the caller passes those and the component never re-derives standing. Each
sign is used once. A sign is either a failure run (exercise or question id, and the count), a Recurring mistake
(module and Mistake-record kind), or the plan; `recordedSign` gives the stored form the `idle_check_in` event keeps.
The sign names the module and mistake kind in the Teacher's prompt and forbids hints. The turn decides whether a
check-in is stale just before release, never this component: it asks for a fresh sign and the fresh State version,
and a changed version, a different or missing sign, or activity after the quiet period drops the check-in. The
check-in's own release then records one outcome: `delivered` when the Teacher spoke, `silent` when it stayed quiet,
`stale` when it was dropped after the sign was used.

**Check-in report** is a pure read of the student's activity rows: it counts `idle_check_in` events by outcome, and
calls a delivered check-in useful when a Run, Submission or message follows it within ten minutes. The usefulness
rate is useful over delivered, or 0 when nothing was delivered. It stores nothing; the Turn state and the staff
report read the same rows.

## The run log

Each analysis run records the turn id, the student, course, module and target (exercise, or Quiz question, or
Editor snapshot event, or student message and its time), the evidence id, the model and verification times, the tokens the model reported
(`null` when it did not answer), the outcome and verdict, the accepted analysis, and the model's raw output capped at
20,000 characters for staff review. The model's tokens are the Co-learner's own; they are not the Teacher's usage.
A run that starts after the Teacher's notice is stored the same way, and the Agents page lists it with the others.

## Model choice

`agents/configured-agents.ts` builds the Co-learner with `createConfiguredCoLearner(settings, ...)`: the same saved
settings row that builds the Teacher, giving the Co-learner its own model in `perAgent` mode and the Teacher's model
in shared mode ([ADR 0014](../../../adr/0014-co-learner-diagnoses-teacher-teaches.md)). `agentsAndCoLearnerForTurn`
reads that row once and returns both. Without an analysis run store there is no Co-learner, and the turn runs without
one.

## Research

Research is the Teacher's in model, voice and attribution: `agents/research.ts` decides, searches and rewrites
on the Teacher's language model, and every new retrieval is a `teacher` decision with the move
`retrieve_passages`, the rule `reading_suggestion_retrieved` and its `retrieval` record. Rows written before
this change keep `co_learner` and still verify on the decision hash chain. The Planning brief holds the
student's verified records only: it receives no passages, and the turn builds the research findings the
Teacher and VerifyShield use for a plan apart from it. The Co-learner does not search and may not import
passage search. The research
operation stays in `agents` under [ADR 0020](../../../adr/0020-co-learner-student-intelligence-and-teacher-research.md)
until the Standard RAG migration moves it.

## Verified imports

`web/tests/component-imports.test.ts` enforces the runtime boundary in the normal test command and CI.
The Co-learner may not import Teacher prompts, move contract internals or passage search at runtime.
Type-only dependencies are permitted, matching the dashed arrows in this view.

- Runtime: `verify-shield` (`checkMistakeAnalysis`), `agents` (`submissionCheckForResult`, `asData` and `dataRule`
  through `index.ts`), `learning-pattern` (`learningPattern`, `weakSpotFailures`), `learning-pattern/gather` (`gatherLearningRecords`), `storage/mistake-analysis-store`
  (`readCheckedChat`; `mistakeRecords` on the same store), `course` (`roadmapForStanding`), `server/bounded-call.ts`
  (`callWithin`), and `shared/error-kind` (`errorKinds`).
- Type-only: `student-model` (`CourseStanding`), `agents` (`AnsweredQuizResult`), `course` (`Course`, `QuizQuestion`, `StudyModule`),
  `learning-pattern` (`LearningPattern`, `LearningPatternRecords`, `WeakSpotFailure`), `language-model` (`ModelTokenUsage`, `StructuredModelResult`), `storage`
  (`QuizAnswerRow`, `SubmissionStore`, `MistakeAnalysisStore`, `MistakeAnalysisRun`, `MistakeRecordRow`, `LearningStateSourceStore`), `verify-shield`
  (`DiagnosticActivity`, `DiagnosticMessage`, `MistakeAnalysisVerdict`), `shared` (`MistakeAnalysis`, the analysis
  schemas, `ReadingSuggestion`, `MistakeTarget`, `ErrorKind`).
- Runtime importers: `turn/handle-turn.ts` (`learningContext`, `planningBrief`, `planningBriefMove`, `readMastery`, `supportSign`, `recordedSign`),
  `agents/configured-agents.ts` (`createCoLearner`, `analysisRequest`), `staff-review/handle-staff-review.ts` (`checkInReport`). Type-only: `agents/contexts.ts`,
  `storage/decision-log.ts`, `storage/supabase-decision-log.ts`, `turn/handle-turn.ts`.
- Tests: `co-learner-component.test.ts` drives the interface with in-memory stores and a scripted model: the three
  evidence kinds each give a checked analysis, a run row and a decision; a timeout and a block; evidence from another
  student, course, module or exercise refused; a chat message with no mistakes; one brief finding per record; the
  version 1 Learning context for a student with failures, Quiz answers and checked messages, with another student's
  records kept out, this turn's Quiz answer and message left out, and no earlier analyses after the read limit; two
  Quiz questions with the same wording each matched to their own answer by id; the provenance tags of weak-spot
  failures, with another student's and another course's records tagging nothing; Recurring mistakes grouped by
  module and kind, with verified, provisional and resolved standings; an unavailable marker when that read fails
  or passes one second, while a failed learning-pattern read still rejects; and weak spots left unchanged.
  `submission-analysis-turn.test.ts`, `run-quiz-analysis-turn.test.ts` and `chat-analysis-turn.test.ts` drive the same
  operations through the turn handler; `planning-brief.test.ts` covers the builder alone. `editor-snapshot-analysis-turn.test.ts`
  drives an accepted snapshot through the turn: the activity row holds its event id and hash and never its code, the run and
  provisional records name that event, the next Learning context carries them, weak spots and mastery stay unchanged, and a
  blocked, timed-out, used-up allowance or observation-off turn analyses nothing.

## Notes

- `LearningContext.stateVersion` is an optional, equality-only SHA-256 fingerprint, keeping contract version 1.
  The Co-learner hashes canonical source metadata with the server's student and course, course definition,
  threshold and supplied course-history id. Storage's read-only `LearningStateSourceStore` supplies the newest
  record identity, time and count of every source, including Quiz retries and blocked or timed-out Co-learner runs,
  plus the published course history and spec fingerprint. Reads are bracketed by metadata snapshots: a changed
  watermark retries the whole read, at most three times, then fails rather than mislabelling the records. A failed
  metadata read fails the turn. Legacy callers without the all-source store leave the optional version absent;
  in-memory callers supply the same read contract. No version is cached,
  interpreted as an ordering, or rendered in the Teacher prompt. `learning-state-version.test.ts` and
  `learning-state-version-migration.test.ts` cover deterministic versions, source changes, scope and persistence.
- The turn builds the Learning context before this turn's analysis, because the analysis's weak-spot count reads the
  pattern in it. The Mistake analysis and the Planning brief therefore join the nested `TeacherContext.learning`
  after it is built; the operation takes them as input for a caller that already holds them.
- The component is the only place the analysis deadline, the analysis check, the run log and the analysis decision
  live. The turn says when to analyse; it never screens or stores the result itself.
- The component writes no mastery and no evidence row; its work never changes the student's standing.
