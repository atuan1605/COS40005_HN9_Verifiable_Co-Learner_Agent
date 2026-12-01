# Component: staff-review

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

`web/server/staff-review/`: `index.ts`, `handle-staff-review.ts`, `handle-staff-conversation.ts`, `review-access.ts`, `conversation-summaries.ts`, `review-mistakes.ts` and `review-signals.ts`. What a lecturer or an administrator may read about one student (ADR 0009, ADR 0013). It decides who may read, writes the staff access log, reads the records through a store and works out the review signals, and adds the student's learning plans and learning pattern, and for the owning lecturer only Course progress with each module's mastery. Part of [server/00-overview.md](00-overview.md).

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
  access["<b>staff-review/review-access.ts</b><br/>reviewAccess, StaffReviewError"]:::comp
  summaries["<b>staff-review/conversation-summaries.ts</b><br/>conversationSummaries"]:::comp
  signals["<b>staff-review/review-signals.ts</b><br/>reviewSignals"]:::comp
  mistakes["<b>staff-review/review-mistakes.ts</b><br/>reviewMistakes, linkedEventIds"]:::comp
  role["<b>staff/staff-role.ts</b><br/>staffRole"]:::near
  course["<b>course/index.ts</b>"]:::near
  gather["<b>learning-pattern/gather.ts</b><br/>gatherLearningPattern"]:::near
  planTitles["<b>learning-plan/index.ts</b><br/>planStepTitle"]:::near
  studentModel["<b>student-model/index.ts</b><br/>moduleStandings, needsEvidence"]:::near
  progress["<b>shared/course-progress.ts</b><br/>courseProgress"]:::near
  reviewStore["<b>storage/staff-review-store.ts</b><br/>supabase-staff-review-store.ts"]:::near
  accessLog["<b>storage/staff-access-log.ts</b><br/>supabase-staff-access-log.ts"]:::near
  db[("<b>Postgres</b>")]:::db

  page ==>|"GET /api/staff/review?studentNumber="| route
  route -->|"handleStaffReview, StaffReviewError"| handle
  convPage ==>|"GET /api/staff/conversation?studentNumber=&moduleId="| convRoute
  convRoute -->|"handleStaffConversation, StaffReviewError"| convHandle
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
  mistakes -.->|"type: StoredMistakeRecord"| reviewStore
  access -->|"staffRole"| role
  access -->|"defaultCourseId"| course
  handle -->|"gatherLearningPattern"| gather
  handle -->|"planStepTitle"| planTitles
  handle -->|"moduleStandings, needsEvidence"| studentModel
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
| What it returns | `StaffReview` (`shared/staff-review.ts`): the student's name, number, campus and email; the latest 100 activity events newest first, plus any older event a signal links to; the submissions with code, per-test results and outcome; one summary per module's conversation (module name, message count, latest message time, newest first, no message bodies); the signals, every revision of each learning plan with the module's name (its id when the course no longer has the module; oldest first, each step in words from the course content, a step the module no longer has shown by its kind and ref) and the whole learning pattern: the weak spots (module, unresolved mistake count, the exercise or question each sits on, last seen), the misconceptions seen, and also the recurring errors, attempts, hint rungs and time on materials that the student never sees. `mistakeRecords` lists the student's checked Mistake records in the course (`mistakeRecords`, from `mistake_records`), newest first: source, module and its name, exercise or question, observation, error kind, confidence, time and an evidence link (ADR 0014). `reviewMistakes` builds the link only from the work already read for this student and course: the Submission with that id on the same module and exercise, the `run_finished` or `quiz_answered` event whose `eventId` and target match, or the student's own message with that id in that module's conversation. Any other reference gives `evidence: null` and the record is still listed. Linked events are kept in the activity list, as a signal's are. Both administrators and lecturers see the records; a student never does. The pattern is read through `gatherLearningPattern`, the same code the turn uses, over stores scoped to the reviewed course. For the owning lecturer only, `mastery` holds the student's Course progress (`courseProgress` from `shared/course-progress`, over every module the course lists) and `modules`, every module of the course with its name, its stored mastery (ADR 0008, read through `masteries` from `module_masteries`) and its state from the student model's `moduleStandings`, the roadmap's rule: recorded unlocks (`unlocks`, from `module_unlocks`) and legacy unlocks count, and missing rows are rebuilt from the course's evidence without writing (ADR 0013). Owning the course grants it, so an administrator who is also the owning lecturer sees it; any other administrator's review has no `mastery` field and no mastery is read for them. A student gets none of it: the role check refuses them before anything is read. |
| One conversation | `handleStaffConversation` (`GET /api/staff/conversation`) takes a student number and a module id, under the same `reviewAccess` rule as the review. A module that the course does not list and the student has no conversation in (`hasConversation`, which reads no message) is 404 and logs nothing; a module a published spec has since dropped still opens. It then records `student_conversation` with the module id, and only then reads the messages. It returns `StaffConversation`: the student, the module name and every message with author, text, exercise and time, ordered by sequence (empty when there is no conversation). |
| Review signals | `reviewSignals(events)` is a pure function of the activity events, run on every opening and never stored. For each passing `submitted` event it looks at the events on the same exercise since the previous pass: a `pasted` of 200 characters or more gives `large_paste_then_pass`, and no `code_run` or `run_finished` gives `pass_without_run`. Each signal carries the ids of the events behind it and a summary worded as "Worth a look". It writes nothing and never touches mastery. |

## Verified imports

- Runtime: `./review-mistakes`, `staff/staff-role` (`staffRole`), `student-model` (`moduleStandings`, `needsEvidence`), `shared/course-progress` (`courseProgress`), `course` (`defaultCourseId`, `moduleName`), `./review-access`, `./conversation-summaries`, `learning-pattern/gather`, `learning-plan` (`planStepTitle`), `./review-signals`.
- Type only: `storage/staff-access-log` (`StaffAccessLog`, `StaffAccessRole`), `storage/staff-review-store` (`StaffReviewStore`, with `learningPlans` and `masteries`), `storage/course-store` (`CourseStore`), `shared/staff-review`.
- It never imports Supabase code; `api/staff/review.get.ts` and `api/staff/conversation.get.ts` pass the stores in. The administrator reads the log through [`admin`](09-admin.md).
- Tests: `review-signals.test.ts` (the two signals), `staff-review-handler.test.ts` (who may open, the Course progress and mastery the owning lecturer alone sees, the log written for every opening, the conversation summaries, the Mistake records with their evidence links (a reference outside the reviewed work gives no link, a lecturer outside the enrolment is refused before they are read, an empty history lists no Mistake records), the one-conversation handler (access rule, log before read, 404s), the log read by an administrator only, with module names) and `staff-access-log-migration.test.ts` (the table is append-only and closed to `anon` and `authenticated`, and keeps a module id for conversation openings only, on PGlite).
