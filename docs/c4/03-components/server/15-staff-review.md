# Component: staff-review

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

`web/server/staff-review/`: `index.ts`, `handle-staff-review.ts`, `handle-staff-conversation.ts`, `handle-knowledge-tracing.ts`, `review-access.ts`, `conversation-summaries.ts`, `review-mistakes.ts`, `review-co-learner-runs.ts`, `review-names.ts` and `review-signals.ts`. What a lecturer or an administrator may read about one student (ADR 0009, ADR 0013). It decides who may read, writes the staff access log for a lecturer's opening, reads the records through a store and works out the review signals, and adds the student's Daily plans, earlier module plans and learning pattern, and for the owning lecturer only Course progress with each module's mastery. Part of [server/00-overview.md](00-overview.md).

Legend: solid = runtime import, dashed = type-only import. Blue = this component, grey = other components, teal = database.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  classDef db fill:#0f766e,stroke:#0a4f4a,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  page["<b>pages/review/[studentNumber].vue</b>"]:::near
  route["<b>api/staff/review.get.ts</b>"]:::near
  handle["<b>staff-review/handle-staff-review.ts</b><br/>handleStaffReview"]:::comp
  convPage["<b>pages/review/conversation.vue</b>"]:::near
  convRoute["<b>api/staff/conversation.get.ts</b>"]:::near
  convHandle["<b>staff-review/handle-staff-conversation.ts</b><br/>handleStaffConversation"]:::comp
  ktPage["<b>pages/review/knowledge-tracing.vue</b>"]:::near
  ktRoute["<b>api/staff/knowledge-tracing.get.ts</b>"]:::near
  ktHandle["<b>staff-review/handle-knowledge-tracing.ts</b><br/>handleKnowledgeTracing"]:::comp
  evidenceStore["<b>storage/supabase-evidence-store.ts</b>"]:::near
  access["<b>staff-review/review-access.ts</b><br/>reviewAccess, StaffReviewError"]:::comp
  summaries["<b>staff-review/conversation-summaries.ts</b><br/>conversationSummaries"]:::comp
  signals["<b>staff-review/review-signals.ts</b><br/>reviewSignals"]:::comp
  mistakes["<b>staff-review/review-mistakes.ts</b><br/>reviewMistakes, evidenceOf, linkedEventIds"]:::comp
  runs["<b>staff-review/review-co-learner-runs.ts</b><br/>reviewCoLearnerRuns"]:::comp
  names["<b>staff-review/review-names.ts</b><br/>namedLearningPattern, namedSubmission"]:::comp
  role["<b>staff/staff-role.ts</b><br/>staffRole"]:::near
  course["<b>course/index.ts</b>"]:::near
  gather["<b>learning-pattern/gather.ts</b><br/>gatherLearningPattern"]:::near
  planTitles["<b>learning-plan/index.ts</b><br/>planStepTitle"]:::near
  studentModel["<b>student-model/index.ts</b><br/>moduleStandings, needsEvidence"]:::near
  coLearner["<b>co-learner/index.ts</b><br/>checkInReport"]:::near
  progress["<b>shared/course-progress.ts</b><br/>courseProgress"]:::near
  reviewStore["<b>storage/staff-review-store.ts</b><br/>supabase-staff-review-store.ts"]:::near
  accessLog["<b>storage/staff-access-log.ts</b><br/>supabase-staff-access-log.ts"]:::near
  db[("<b>Postgres</b>")]:::db

  page ==>|"GET /api/staff/review?studentNumber="| route
  route -->|"handleStaffReview, StaffReviewError"| handle
  convPage ==>|"GET /api/staff/conversation?studentNumber=&moduleId="| convRoute
  convRoute -->|"handleStaffConversation, StaffReviewError"| convHandle
  ktPage ==>|"GET /api/staff/knowledge-tracing?studentNumber=&moduleId="| ktRoute
  ktRoute -->|"handleKnowledgeTracing, StaffReviewError"| ktHandle
  ktRoute -->|"createSupabase...Store, ...Log"| reviewStore
  ktRoute -->|"createSupabaseStaffAccessLog"| accessLog
  ktRoute -->|"createSupabaseEvidenceStore"| evidenceStore
  ktHandle -->|"reviewAccess"| access
  ktHandle -->|"traceMastery, masteryParametersFor"| studentModel
  ktHandle -->|"moduleName"| course
  ktHandle -.->|"type: StaffAccessLog"| accessLog
  ktHandle -.->|"type: ThresholdChange"| reviewStore
  evidenceStore -->|"secret key"| db
  handle -->|"reviewAccess"| access
  handle -->|"conversationSummaries"| summaries
  convHandle -->|"reviewAccess"| access
  convHandle -->|"moduleName"| course
  summaries -->|"moduleName"| course
  handle -->|"moduleName"| course
  convHandle -.->|"type: StaffAccessLog"| accessLog
  convRoute -->|"createSupabase...Store, ...Log"| reviewStore
  convRoute -->|"createSupabaseStaffAccessLog"| accessLog
  handle -->|"reviewSignals"| signals
  handle -->|"reviewMistakes, linkedEventIds"| mistakes
  mistakes -->|"moduleName"| course
  handle -->|"reviewCoLearnerRuns"| runs
  handle -->|"namedLearningPattern, namedSubmission"| names
  names -->|"moduleName, studyModule,<br/>canonicalModuleId"| course
  names -.->|"type: LearningPattern"| gather
  names -.->|"type: StoredSubmission"| reviewStore
  runs -->|"evidenceOf"| mistakes
  runs -->|"moduleName"| course
  runs -.->|"type: StoredCoLearnerRun"| reviewStore
  mistakes -.->|"type: StoredMistakeRecord"| reviewStore
  access -->|"staffRole"| role
  access -->|"defaultCourseId"| course
  handle -->|"gatherLearningPattern"| gather
  handle -->|"planStepTitle"| planTitles
  handle -->|"moduleStandings, needsEvidence"| studentModel
  handle -->|"checkInReport"| coLearner
  handle -->|"courseProgress"| progress
  access -.->|"type: StaffReviewStore"| reviewStore
  handle -.->|"type: StaffAccessLog"| accessLog
  route -->|"createSupabase...Store, ...Log"| reviewStore
  route -->|"createSupabaseStaffAccessLog"| accessLog
  reviewStore -->|"secret key"| db
  accessLog -->|"secret key"| db
```

## Behaviour (from the code)

| Step | What happens |
|---|---|
| Who may open | No email: `StaffReviewError` 401. An email that is neither an administrator's nor a lecturer's (a student): 403. An administrator may open any student (404 for a student number that does not exist) and reads the Python course. A lecturer only a student enrolled in a course they own (`ownedCourseOf`); any other student, existing or not, is 403, so a number cannot be probed. A person who is both is treated as the administrator. |
| Logging | After the role check and before any record is read, `accessLog.record` writes who (email and role), which student, the course and what was opened (`student_review`). If that write fails the request fails and nothing is handed over. A refused request writes nothing. |
| What it returns | `StaffReview` (`shared/staff-review.ts`): the student's name, number, campus and email; the latest 100 activity events newest first, plus any older event a signal links to; the submissions with code, per-test results and outcome, each with its module's name and its exercise's title; one summary per module's conversation (module name, message count, latest message time, newest first, no message bodies); the signals, the Daily plans newest first (each step with its module, whether it is done and its reason), every revision of each earlier module plan with the module's name (its id when the course no longer has the module; oldest first, each step in words from the course content, a step the module no longer has shown by its kind and ref) and the whole learning pattern: the weak spots (module, unresolved mistake count, the exercise or question each sits on, last seen), and also the recurring errors, attempts, hint rungs and time on materials that the student never sees. `review-names.ts` names every item from the course the student is enrolled in, keeping the ids for linking: `namedLearningPattern` adds `moduleName` to weak spots, hint rungs and time on materials, a `title` to each attempt (the exercise's title) and to each weak-spot target (the exercise's title, or "Quiz question N" by its place in the module's quiz), and `namedSubmission` adds a submission's `moduleName` and `exerciseTitle`. A module listed without content is named like any other; a name falls back to its id when the course no longer has the module, exercise or question. Nothing new is read and the storage schema is unchanged; the store hands submissions over as `StoredSubmission`, without the names. `mistakeRecords` lists the student's checked Mistake records in the course (`mistakeRecords`, from `mistake_records`), newest first: source, module and its name, exercise or question, observation, error kind, confidence, time and an evidence link (ADR 0014). `reviewMistakes` builds the link only from the work already read for this student and course: the Submission with that id on the same module and exercise, the `run_finished` or `quiz_answered` event whose `eventId` and target match, or the student's own message with that id in that module's conversation. Any other reference gives `evidence: null` and the record is still listed. Linked events are kept in the activity list, as a signal's are. Both administrators and lecturers see the records; a student never does. `coLearnerRuns` lists the Co-learner's run log for the student in the course (`coLearnerRuns`, from `co_learner_runs`), newest first, one entry per run (ADR 0014): turn id, source, module and its name, exercise or question, start time, `modelMs` (the model call) and `verificationMs` (the VerifyShield check), input and output tokens (null when the provider reported none), outcome (`ok`, `timeout` or `blocked`), the VerifyShield verdict (`allow`, `trim`, `block` or null), the checked analysis (null unless the outcome is `ok`) and an evidence link built by the same `evidenceOf` as a Mistake record's. The log keeps no prompt, no student code and no message text, and the store selects only these columns. The page words a `timeout` or `blocked` run as "the Teacher answered without it", and a block with no verdict (the analysis failed its shape before the VerifyShield ruled) as "Blocked as unusable". Runs are read only after the access log entry is written, under the same rule as the records, so every per-student reading of a run's analysis is audited; an administrator's cross-student view in [`admin`](09-admin.md) names no student and shows no analysis. The pattern is read through `gatherLearningPattern`, the same code the turn uses, over stores scoped to the reviewed course. For the owning lecturer only, `mastery` holds the student's Course progress (`courseProgress` from `shared/course-progress`, over every module the course lists) and `modules`, every module of the course with its name, its stored mastery (ADR 0008, read through `masteries` from `module_masteries`) and its state from the student model's `moduleStandings`, the roadmap's rule: recorded unlocks (`unlocks`, from `module_unlocks`) and legacy unlocks count, and missing rows are rebuilt from the course's evidence without writing (ADR 0013). Owning the course grants it, so an administrator who is also the owning lecturer sees it; any other administrator's review has no `mastery` field and no mastery is read for them. A student gets none of it: the role check refuses them before anything is read. `checkIns` counts the student's Teacher check-ins from the whole Activity log by outcome (delivered, silent, stale) and, for the delivered ones, how many the student acted on within ten minutes (a Run, Submission or message), with `usefulnessRate` = useful / delivered or 0; it is the Co-learner's pure `checkInReport`, worked out on opening and never stored. |
| One conversation | `handleStaffConversation` (`GET /api/staff/conversation`) takes a student number and a module id, under the same `reviewAccess` rule as the review. A module that the course does not list and the student has no conversation in (`hasConversation`, which reads no message) is 404 and logs nothing; a module a published spec has since dropped still opens. It then records `student_conversation` with the module id, and only then reads the messages. It returns `StaffConversation`: the student, the module name and every message with author, text, exercise and time, ordered by sequence (empty when there is no conversation). |
| Knowledge Tracing | `handleKnowledgeTracing` (`GET /api/staff/knowledge-tracing`) takes a student number and a module id. After `reviewAccess` it refuses (403) anyone but the lecturer who owns the student's course: another lecturer, an administrator who is not that lecturer, a student. An empty module id is 404. It then records `knowledge_tracing` with the module id, and only then reads the course, the student's evidence through the course-scoped evidence store and the course's threshold changes (`thresholdChanges`, from `course_history`). A module the course does not list and with no evidence is 404 (after the log entry); a dropped module with evidence is still traced. The module's evidence is replayed through the student model's `traceMastery` with `masteryParametersFor(course.masteryThreshold)`, today's rules. It returns `KnowledgeTrace`: the student, the module and its name, today's threshold, the prior and one step per item of evidence oldest first (submission with exercise or quiz answer with question, passed or not, time, mastery before and after, `raised` / `held` / `did_not_count` with its reason, `firstMastered`, and `thresholdChanged` when the threshold in force at the step's time, read from the first later change's previous value, differs from today's). After the log entry it also reads the student's activity log (`activity`), every decision of the student in the course-scoped Decision log (`list({ studentId, all: true })`, not the newest hundred other readers get), the checked Mistake records and the module's conversation, and `traceActivity` (`trace-activity.ts`) splits the module's activity by the step times: each step's `activity` holds what came after the previous step up to its own time (the first step everything before it), and `trailingActivity` what came after the last. It lists finished Runs and their outcomes (a Run or paste with no module is placed by its exercise), hint rungs from the ruled moves (`hintRung`), time on materials (the learning pattern's `materialsStretches`, split at the step times), pastes at least `largePasteCharacters` long (the Review signal rule), checked Mistake analyses, and a count of the conversation's timed messages; messages that kept no time are counted apart as `untimedMessageCount`, shown on the page as "N messages without a time". No message text is copied. `held` means mastery did not move (it never falls, ADR 0018); a wrong answer the learning step lifts is `raised`. Nothing is stored and nothing but the log entry is written. |
| Review signals | `reviewSignals(events)` is a pure function of the activity events, run on every opening and never stored. For each passing `submitted` event it looks at the events on the same exercise since the previous pass: a `pasted` of 200 characters or more gives `large_paste_then_pass`, and no `code_run` or `run_finished` gives `pass_without_run`. Each signal carries the ids of the events behind it and a summary worded as "Worth a look". It writes nothing and never touches mastery. |

## Verified imports

- Runtime: `./review-mistakes` (`reviewMistakes`, `linkedEventIds`, and `evidenceOf` with its `EvidenceReference` type for `./review-co-learner-runs`), `./review-co-learner-runs`, `./review-names` (`namedLearningPattern`, `namedSubmission`), `staff/staff-role` (`staffRole`), `student-model` (`moduleStandings`, `needsEvidence`, `traceMastery`, `masteryParametersFor`), `shared/course-progress` (`courseProgress`), `course` (`defaultCourseId`, `moduleName`, `canonicalModuleId`), `co-learner` (`checkInReport`), `./review-access`, `./conversation-summaries`, `learning-pattern/gather`, `learning-plan` (`planStepTitle`), `daily-plan` (`dailyPlanStepTitle`, `dailyPlanStepDone`), `./review-signals`.
- Type only: `storage/staff-access-log` (`StaffAccessLog`, `StaffAccessRole`), `storage/staff-review-store` (`StaffReviewStore`, with `dailyPlans`, `learningPlans` and `masteries`; `StoredMistakeRecord`, `StoredCoLearnerRun` and `StoredSubmission`), `learning-pattern` (`LearningPattern`), `storage/course-store` (`CourseStore`), `shared/staff-review`.
- It never imports Supabase code; `api/staff/review.get.ts`, `api/staff/conversation.get.ts` and `api/staff/knowledge-tracing.get.ts` pass the stores in. The administrator reads the log through [`admin`](09-admin.md).
- Tests: `review-signals.test.ts` (the two signals), `staff-review-handler.test.ts` (who may open, the Course progress and mastery the owning lecturer alone sees, the log written for every lecturer's opening and none for the administrator's, the conversation summaries, the names on the learning pattern and submissions (a module listed without content included, ids kept, a dropped module or exercise by its id), the Mistake records with their evidence links (a reference outside the reviewed work gives no link, a lecturer outside the enrolment is refused before they are read, an empty history lists no Mistake records), the Co-learner runs (timings, tokens, outcome, verdict and checked analysis newest first; a timeout and a block with no analysis; a Run's log linked to its kept activity event; no field beyond the log's own; read only after the access log is written, and never for a student or a lecturer outside the enrolment), the one-conversation handler (access rule, log before read, 404s), the Knowledge Tracing handler (steps, tags, reasons, first-mastered and threshold-change marks; only the owning lecturer; log before any read; prior only for an untouched module, a dropped module still traced; no other student's or course's evidence; nothing written), the log read by an administrator only, with module names; the check-ins, with no check-ins reported as zeros and delivered/silent/stale counted with the usefulness rate) and `staff-access-log-migration.test.ts` (the table is append-only and closed to `anon` and `authenticated`, and keeps a module id for conversation and Knowledge Tracing openings only, on PGlite).
