# Component: routes

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

HTTP endpoints of the server. They only read the session, build the dependencies, call a handler and map
errors to HTTP status codes. Part of [server/00-overview.md](00-overview.md).

Legend: solid = runtime import, thick = HTTP call with no import. Blue = this component, grey = another component.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  spa["<b>Web app</b>"]:::near

  subgraph routes["routes"]
    direction TB
    turnRoute["<b>routes/turn.post.ts</b><br/>POST /turn"]:::comp
    adminRoute["<b>api/admin/*.post.ts</b><br/>POST /api/admin/settings, connection-test,<br/>decisions, students, staff-access,<br/>agent-runs, learning-event-queue,<br/>verify-shield-rules"]:::comp
    suiteRoute["<b>api/admin/security-suite.get.ts</b><br/>GET /api/admin/security-suite"]:::comp
    runRoute["<b>api/admin/security-run.post.ts</b><br/>POST /api/admin/security-run"]:::comp
    recordsRoute["<b>api/admin/security-records.get.ts</b><br/>GET /api/admin/security-records"]:::comp
    recordRoute["<b>api/admin/security-records/[id].get.ts</b><br/>GET /api/admin/security-records/:id"]:::comp
    deleteRoute["<b>api/admin/security-records/[id].delete.ts</b><br/>DELETE /api/admin/security-records/:id"]:::comp
    evalRoutes["<b>api/admin/sys-eval-*</b><br/>GET set, POST run,<br/>GET and DELETE records"]:::comp
    studentRoute["<b>api/student.post.ts</b><br/>POST /api/student"]:::comp
    submissionRoute["<b>api/submission.post.ts</b><br/>POST /api/submission"]:::comp
    helpRoute["<b>api/help.get.ts</b><br/>GET /api/help"]:::comp
    myCoursesRoute["<b>api/my-courses.get.ts</b><br/>GET /api/my-courses"]:::comp
  end

  handleTurn["<b>turn</b>"]:::near
  handleStudent["<b>student/index.ts</b>"]:::near
  handleHelp["<b>help</b>"]:::near
  handleMyCourses["<b>my-courses</b>"]:::near
  handleAdmin["<b>admin</b>"]:::near
  agents["<b>agents/index.ts</b>"]:::near
  stores["<b>storage</b><br/>supabase-* stores"]:::near
  shield["<b>verify-shield</b><br/>index.ts"]:::near
  cyber["<b>cyber-security</b><br/>index.ts"]:::near
  sysEval["<b>sys-eval</b><br/>index.ts"]:::near
  lm["<b>language-model</b><br/>index.ts"]:::near
  studentId["<b>shared/student-id.ts</b>"]:::near
  course["<b>course/index.ts</b>"]:::near

  spa ==>|"turn events"| turnRoute
  spa ==>|"admin requests"| adminRoute
  spa ==>|"the injection suite"| suiteRoute
  spa ==>|"a Cyber test run"| runRoute
  spa ==>|"an Eval run"| evalRoutes
  evalRoutes -->|"handleEval* and evalRunGuard"| sysEval
  evalRoutes -->|"the evaluation record store"| stores
  spa ==>|"past Cyber test records"| recordsRoute
  spa ==>|"one Cyber test record"| recordRoute
  spa ==>|"delete a Cyber test record"| deleteRoute
  spa ==>|"reported actions"| studentRoute
  spa ==>|"read a submission"| submissionRoute
  spa ==>|"contacts"| helpRoute
  helpRoute -->|"handleHelp"| handleHelp
  helpRoute -->|"sessionStudentId"| studentId
  helpRoute -->|"staffSessionEmail"| staffEmail
  helpRoute -->|"createSupabaseCourseContactStore"| stores
  spa ==>|"enrolled courses"| myCoursesRoute
  myCoursesRoute -->|"handleMyCourses"| handleMyCourses
  myCoursesRoute -->|"sessionStudentId"| studentId
  myCoursesRoute -->|"staffSessionEmail"| staffEmail
  myCoursesRoute -->|"contact, course, conversation,<br/>mastery, unlock, evidence stores"| stores

  turnRoute -->|"sessionStudentId"| studentId
  studentRoute -->|"sessionStudentId, sessionEmail"| studentId
  turnRoute -->|"createProductionTurn, startTurn,<br/>UnknownExerciseError"| handleTurn
  studentRoute -->|"handleStudent,<br/>SignInRequiredError,<br/>StudentRequestError"| handleStudent
  studentRoute -->|"createSupabaseActivityLog,<br/>profile, mindmap, course, files"| stores
  staffEmail["<b>auth/staff-session-email.ts</b><br/>confirmed email, secret key"]:::near
  adminRoute -->|"adminRoute and one handler each"| handleAdmin
  handleAdmin -->|"staffSessionEmail"| staffEmail
  adminRoute -->|"3 createSupabase...Store"| stores
  suiteRoute -->|"handleSuiteRequest and<br/>InjectionSuiteInvalidError"| cyber
  suiteRoute -->|"2 error classes"| handleAdmin
  suiteRoute -->|"staffSessionEmail"| staffEmail
  runRoute -->|"handleRunRequest, runInjectionSuite,<br/>budget and 2 error classes"| cyber
  runRoute -->|"2 error classes"| handleAdmin
  runRoute -->|"staffSessionEmail"| staffEmail
  runRoute -->|"createConfiguredAgents"| agents
  runRoute -->|"resolveModelChoice,<br/>modelAddressLocked"| lm
  runRoute -->|"verifyShieldForTurn"| shield
  runRoute -->|"model settings and shield stores"| stores
  recordsRoute -->|"handleRecordsRequest"| cyber
  recordsRoute -->|"2 error classes"| handleAdmin
  recordsRoute -->|"staffSessionEmail"| staffEmail
  recordsRoute -->|"the record store"| stores
  recordRoute -->|"handleRecordRequest and<br/>CyberTestRecordNotFoundError"| cyber
  recordRoute -->|"2 error classes"| handleAdmin
  recordRoute -->|"staffSessionEmail"| staffEmail
  recordRoute -->|"the record store"| stores
  deleteRoute -->|"handleDeleteRecordRequest and<br/>CyberTestRecordNotFoundError"| cyber
  deleteRoute -->|"2 error classes"| handleAdmin
  deleteRoute -->|"staffSessionEmail"| staffEmail
  deleteRoute -->|"the record store"| stores
  studentRoute -->|"defaultCourseId"| course
  submissionRoute -->|"defaultCourseId"| course
  submissionRoute -->|"sessionStudentId"| studentId
  submissionRoute -->|"createSupabaseSubmissionStore"| stores
  turnRoute -->|"createSubmissionSandbox"| sandbox["<b>sandbox</b>"]:::near
  turnRoute -->|"defaultCourseId"| course

  style routes fill:none,stroke:#8b949e,stroke-dasharray:5 4
```

## Files

| File | Responsibility (from the code) |
|---|---|
| `routes/turn.post.ts` | Returns 401 when there is no session, and 403 for a student not enrolled in the course (`supabase-enrollment-store`). Builds the production turn (`createProductionTurn`) and hands the event to `startTurn`, which decides whether it needs the model and whether it streams; the route writes the answer as JSON or NDJSON ([turn](02-turn.md)). It uses Vercel `waitUntil` to keep the invocation alive for analysis after the response finishes. The database stamps the course history entry on decisions. |
| `api/student.post.ts` | Returns 401 when there is no session and 400 for a rejected report. Builds the activity log, course, profile, mindmap and student-file stores and passes them to `handleStudent`, with `lecturerEmails` and `staffSessionEmail`, which the handler calls only for a request that carries a department. A preview is not selected here. |
| `api/my-courses.get.ts` | Builds the course contact and course stores and, per course, the conversation, mastery, unlock and evidence stores, and passes them to `handleMyCourses` with the session's student id and staff email. |
| `api/admin/{settings,connection-test,decisions,students,staff-access,agent-runs,learning-event-queue,verify-shield-rules}.post.ts` | One endpoint per area of the administrator's pages, each building only the stores its handler reads. `adminRoute` reads the confirmed email from the user record (never a JWT claim, the body or user metadata) and maps the handlers' refusals to 401, 403, 400 and 404. See [server/09-admin.md](09-admin.md). |
| `api/staff/knowledge-tracing.get.ts` | `GET ?studentNumber=&moduleId=`. Reads the confirmed email, builds the staff review, staff access log, course and course-scoped evidence stores and calls `handleKnowledgeTracing`; a refusal (`StaffReviewError`) answers with its status (401, 403, 404). See [server/15-staff-review.md](15-staff-review.md). |
| `api/staff/conversation.get.ts` | `GET ?studentNumber=&moduleId=`. Reads the confirmed email, builds the staff review, staff access log and course stores and calls `handleStaffConversation`; a refusal (`StaffReviewError`) answers with its status (401, 403, 404). See [server/15-staff-review.md](15-staff-review.md). |
| `api/staff/review.get.ts` | `GET ?studentNumber=`. Reads the confirmed email, builds the staff review and staff access log stores and calls `handleStaffReview`; a refusal (`StaffReviewError`) answers with its status (401, 403, 404). See [server/15-staff-review.md](15-staff-review.md). |
| `api/lecturer/assistant.post.ts` | Reads the confirmed email and the body and calls `handleAssistant` with the lecturer store, the Assistant usage log and the Assistant built from the saved model settings, only once the request is accepted. See [lecturer](10-lecturer.md). |
| `api/lecturer/students.post.ts` | The owning lecturer finds a student by email, adds them to the course or removes them. Imports `lecturer/handle-enrollment`, `auth/staff-session-email` and `storage/supabase-enrollment-store`. |
| `api/interview.post.ts` | Returns 401 without a session, and 403 for a student not enrolled in the course. Hands the student's read, start, answer or end to `handleStudentInterview`. |
| `api/lecturer/interviews.{get,post}.ts` | Read the confirmed email and call `handleLecturerInterviews`: the students' Interview states, and the unlock, lock and question-count changes. |
| `api/staff/interviews.{get,post}.ts` | Read the confirmed email and call `handleStaffInterviews`: one student's Interviews, and asking again for an analysis that failed. |
| `api/admin/security-suite.get.ts` | Reads the confirmed email and the committed suite asset and calls `handleSuiteRequest`: 401 without a session, 403 for anyone but the administrator, and 500 with the full problem list when the suite does not parse or a family is short of fifteen cases. Sent `Cache-Control: private, no-store`. See [server/19-cyber-security.md](19-cyber-security.md). |
| `api/admin/security-run.post.ts` | Reads the confirmed email and the suite asset and calls `handleRunRequest`, answering with 401, 403, 400 for an unknown case or record to rerun, 409 when a run is already streaming in any section, or 500 for an invalid suite. The run is returned as NDJSON (`application/x-ndjson`), one run event per line, with buffering turned off (`server/ndjson-stream.ts`); pulling the stream builds the model from the saved settings once, and cancelling it aborts the run and releases the one-run guard. When the stream closes, however it closes, the route's record store writes one Cyber test record; a failed write is logged and does not touch the stream. |
| `api/admin/security-records.get.ts` | Reads the confirmed email, builds the record store and calls `handleRecordsRequest`: 401 without a session, 403 for anyone but the administrator, and the stored records newest first without their case results. Sent `Cache-Control: private, no-store`. See [server/19-cyber-security.md](19-cyber-security.md). |
| `api/admin/security-records/[id].get.ts` | Calls `handleRecordRequest` with the id from the path: 401, 403, that route's full record with cases and the per-family tally, or 404 for an unknown or malformed id. Sent `Cache-Control: private, no-store`. |
| `api/admin/security-records/[id].delete.ts` | Calls `handleDeleteRecordRequest` with the id from the path: 401, 403, `{ deleted: true }`, or 404 for an unknown or malformed id. |
| `api/admin/sys-eval-set.get.ts` | `GET ?section=`: the section's cases and usual token use. 400 for an unknown section. See [server/25-sys-eval.md](25-sys-eval.md). |
| `api/admin/sys-eval-run.post.ts` | Runs a section, or chosen cases of it, and streams NDJSON through `ndjson-stream.ts`, as the Security run does. Builds the model from the saved settings; the search section gets the `embed` connection and the bundled PDFs instead. 400, 401, 403 or 409 before any model call. |
| `api/admin/sys-eval-records.get.ts`, `sys-eval-records/[id].{get,delete}.ts` | A section's records newest first (`?section=`), one record with its cases, and its removal; 404 for an unknown id. |
| `api/submission.post.ts` | Returns 401 when there is no session. With an `id`, returns that submission to the session student, 403 when it belongs to someone else, and 404 when it does not exist. Without an `id`, returns the session student's submissions. |
| `api/help.get.ts` | Reads the session student id and the confirmed email, builds the course contact store and calls `handleHelp` with the configured `ownerEmail`: 401 without a session. It reads no query or body. See [server/24-help.md](24-help.md). |

## The shared route shell

Every endpoint is `apiRoute` (`server/api-route.ts`): it sends `Cache-Control: private, no-store`, hands the handler the runtime config and a Supabase connection, and answers a refusal with its status. A refusal is any error that extends `RequestError` (`server/request-error.ts`), which carries its status code, the message the caller may read and any data; `SignInRequiredError` is defined there once. Any other error is rethrown, so its message never reaches the caller. The staff access log is written inside the staff handlers, not by the shell. `server/injection-suite-asset.ts` reads the committed suite for the two routes that need it.

## Verified imports

Every route below also imports `api-route` (`apiRoute`), the administrator's through `admin/admin-route`.


- `turn.post.ts`: `shared/student-id`, `turn/production-turn` (`createProductionTurn`), `turn/start-turn` (`startTurn`), `turn/turn-errors` (`UnknownExerciseError`).
- `api/submission.post.ts`: `shared/student-id`, `course` (`defaultCourseId`), `storage/supabase-submission-store`, `storage/submission-store` (`SubmissionRefusedError`, `SubmissionNotFoundError`).
- `api/help.get.ts`: `shared/student-id`, `auth/staff-session-email`, `help/handle-help`, `storage/supabase-course-contact-store`.
- `api/my-courses.get.ts`: `shared/student-id`, `shared/supabase-server` (`createRequestClient`), `auth/staff-session-email`, `my-courses/handle-my-courses`, `storage/supabase-conversation-store`, `supabase-course-contact-store`, `supabase-course-store`, `supabase-evidence-store`, `supabase-mastery-store`, `supabase-unlock-store`.
- `student.post.ts`: `shared/student-id`, `course` (`defaultCourseId`), `storage/supabase-activity-log`, `supabase-course-store`, `supabase-mindmap-store`, `supabase-profile-store`, `supabase-student-file-store`, `auth/staff-session-email`, `student` (`handleStudent`, `SignInRequiredError`, `StudentRequestError`).
- `admin/*.post.ts`: `admin/admin-route` (`adminRoute`), its area's handler, and the Supabase stores that handler takes.
- `staff/knowledge-tracing.get.ts`: `auth/staff-session-email`, `staff-review` (`handleKnowledgeTracing`), `storage/supabase-course-store`, `supabase-evidence-store`, `supabase-staff-review-store`, `supabase-staff-access-log`.
- `staff/conversation.get.ts`: `auth/staff-session-email`, `staff-review` (`handleStaffConversation`), `storage/supabase-course-store`, `supabase-staff-review-store`, `supabase-staff-access-log`.
- `staff/review.get.ts`: `auth/staff-session-email`, `staff-review` (`handleStaffReview`), `storage/supabase-staff-review-store`, `supabase-staff-access-log`.
- `admin/security-suite.get.ts`: `admin/administrator` (`SignInRequiredError`, `ProductOwnerRequiredError`), `auth/staff-session-email`, `cyber-security` (`handleSuiteRequest`, `InjectionSuiteInvalidError`).
- `admin/security-run.post.ts`: `agents` (`createConfiguredAgents`), `language-model` (`modelAddressLocked`, `resolveModelChoice`), `storage/supabase-model-settings-store`, `supabase-verify-shield-store`, `supabase-cyber-test-record-store`, `verify-shield` (`verifyShieldForTurn`), `auth/staff-session-email`, `cyber-security` (`handleRunRequest`, `injectionRunBudgetMs`, `InjectionRunInProgressError`, `InjectionSuiteInvalidError`, `runInjectionSuite`), `admin/administrator` (`SignInRequiredError`, `ProductOwnerRequiredError`), `shared/injection-suite` (type).
- `admin/security-records.get.ts`: `admin/administrator` (`SignInRequiredError`, `ProductOwnerRequiredError`), `auth/staff-session-email`, `cyber-security` (`handleRecordsRequest`), `storage/supabase-cyber-test-record-store`.
- `admin/security-records/[id].get.ts`: the same, with `cyber-security` (`handleRecordRequest`, `parseRecordId`, `CyberTestRecordNotFoundError`).
- `admin/security-records/[id].delete.ts`: the same, with `cyber-security` (`handleDeleteRecordRequest`, `parseRecordId`, `CyberTestRecordNotFoundError`).
- `admin/sys-eval-*`: `sys-eval` (the handlers, `evalRunGuard`, `readFindDocuments`), `storage/supabase-sys-eval-record-store`, `auth/staff-session-email`; the run also `agents`, `language-model`, `verify-shield`, `ndjson-stream`, and the model settings and rule stores.
- The course of the turn is named in `turn/production-turn.ts` (`defaultCourseId`: every student is enrolled in the Python course), which also creates the stores of student data for it, including stored mastery (ADR 0008).
- Auto-imported, no import statement: `defineEventHandler`, `readBody`, `createError`, `sendStream`, `setResponseHeader`, `useRuntimeConfig`, `getRouterParam`.

## Tests

No test imports these files. `turn-endpoint.test.ts` and `start-turn.test.ts` test the turn component directly, and the admin tests each handler.

- `turn/production-turn.ts` passes optional bounded research only when server runtime configuration `agenticResearch` (`NUXT_AGENTIC_RESEARCH`) is `on`, `true` or `1`. The default is `off`; missing or other values keep legacy Standard retrieval. Browser input cannot enable it. Turning it off rolls back on the next configured server start.
