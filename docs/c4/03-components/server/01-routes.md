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
    adminRoute["<b>api/admin.post.ts</b><br/>POST /api/admin"]:::comp
    suiteRoute["<b>api/admin/security-suite.get.ts</b><br/>GET /api/admin/security-suite"]:::comp
    runRoute["<b>api/admin/security-run.post.ts</b><br/>POST /api/admin/security-run"]:::comp
    recordsRoute["<b>api/admin/security-records.get.ts</b><br/>GET /api/admin/security-records"]:::comp
    recordRoute["<b>api/admin/security-records/[id].get.ts</b><br/>GET /api/admin/security-records/:id"]:::comp
    deleteRoute["<b>api/admin/security-records/[id].delete.ts</b><br/>DELETE /api/admin/security-records/:id"]:::comp
    studentRoute["<b>api/student.post.ts</b><br/>POST /api/student"]:::comp
    submissionRoute["<b>api/submission.post.ts</b><br/>POST /api/submission"]:::comp
  end

  handleTurn["<b>turn/handle-turn.ts</b>"]:::near
  handleStudent["<b>student/index.ts</b>"]:::near
  handleAdmin["<b>admin/handle-admin.ts</b>"]:::near
  agents["<b>agents/index.ts</b>"]:::near
  stores["<b>storage</b><br/>supabase-* stores"]:::near
  shield["<b>verify-shield</b><br/>index.ts"]:::near
  cyber["<b>cyber-security</b><br/>index.ts"]:::near
  lm["<b>language-model</b><br/>index.ts"]:::near
  studentId["<b>shared/student-id.ts</b>"]:::near
  course["<b>course/index.ts</b>"]:::near

  spa ==>|"turn events"| turnRoute
  spa ==>|"admin requests"| adminRoute
  spa ==>|"the injection suite"| suiteRoute
  spa ==>|"a Cyber test run"| runRoute
  spa ==>|"past Cyber test records"| recordsRoute
  spa ==>|"one Cyber test record"| recordRoute
  spa ==>|"delete a Cyber test record"| deleteRoute
  spa ==>|"reported actions"| studentRoute
  spa ==>|"read a submission"| submissionRoute

  turnRoute -->|"sessionStudentId"| studentId
  studentRoute -->|"sessionStudentId, sessionEmail"| studentId
  turnRoute -->|"handleTurn, streamTurn,<br/>UnknownExerciseError"| handleTurn
  studentRoute -->|"handleStudent,<br/>SignInRequiredError,<br/>StudentRequestError"| handleStudent
  turnRoute -->|"agentsAndCoLearnerForTurn"| agents
  turnRoute -->|"createSupabase...Store"| stores
  studentRoute -->|"createSupabaseActivityLog,<br/>profile, mindmap, course, files"| stores
  turnRoute -->|"verifyShieldForTurn"| shield
  staffEmail["<b>auth/staff-session-email.ts</b><br/>confirmed email, secret key"]:::near
  adminRoute -->|"staffSessionEmail"| staffEmail
  adminRoute -->|"handleAdmin and 4 error classes"| handleAdmin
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
| `routes/turn.post.ts` | Returns 401 when there is no session. Module and exercise selection, module preview, plan agreement, study suggestion dismissal and editor snapshots skip model and shield settings. A `plan_request` from the panel returns JSON. `message` and `submission` return an NDJSON stream. `run_finished` and `quiz_answer` stream when the client requests NDJSON and otherwise return JSON. The route passes the Supabase stores and running commit to `handleTurn` or `streamTurn`. For eligible messages it uses Vercel `waitUntil` to keep the invocation alive for analysis after the response finishes. The database stamps the course history entry on decisions. |
| `api/student.post.ts` | Returns 401 when there is no session and 400 for a rejected report. Builds the activity log, course, profile, mindmap and student-file stores and passes them to `handleStudent`. A preview is not selected here. |
| `api/admin.post.ts` | Builds the admin request once (the confirmed email from the user record, read with the secret key, `adminEmails`, the env model settings, `verifyShield` and six Supabase stores, including the staff access log and the course store that names its modules) and dispatches on the body: a `role` event goes to `checkAdminRole` before the request is built, a `testConnection` event to `handleConnectionTest`, everything else to `handleAdmin`. A JWT email claim, the request body and user metadata are not the email. Maps `SignInRequiredError`, `ProductOwnerRequiredError`, `ModelSettingsError`, `AdminRequestError` and `AdminNotFoundError` to their `statusCode`. |
| `api/staff/knowledge-tracing.get.ts` | `GET ?studentNumber=&moduleId=`. Reads the confirmed email, builds the staff review, staff access log, course and course-scoped evidence stores and calls `handleKnowledgeTracing`; maps `StaffReviewError` to its status (401, 403, 404). Sent `Cache-Control: private, no-store`. See [server/15-staff-review.md](15-staff-review.md). |
| `api/staff/conversation.get.ts` | `GET ?studentNumber=&moduleId=`. Reads the confirmed email, builds the staff review, staff access log and course stores and calls `handleStaffConversation`; maps `StaffReviewError` to its status (401, 403, 404). Sent `Cache-Control: private, no-store`. See [server/15-staff-review.md](15-staff-review.md). |
| `api/staff/review.get.ts` | `GET ?studentNumber=`. Reads the confirmed email, builds the staff review and staff access log stores and calls `handleStaffReview`; maps `StaffReviewError` to its status (401, 403, 404). Sent `Cache-Control: private, no-store`. See [server/15-staff-review.md](15-staff-review.md). |
| `api/admin/security-suite.get.ts` | Reads the confirmed email and the committed suite asset and calls `handleSuiteRequest`: 401 without a session, 403 for anyone but the administrator, and 500 with the full problem list when the suite does not parse or a family is short of fifteen cases. Sent `Cache-Control: private, no-store`. See [server/19-cyber-security.md](19-cyber-security.md). |
| `api/admin/security-run.post.ts` | Reads the confirmed email and the suite asset and calls `handleRunRequest`, answering with 401, 403, 409 when a run is already streaming, or 500 for an invalid suite. The run is returned as NDJSON (`application/x-ndjson`), one run event per line, with buffering turned off; pulling the stream builds the model from the saved settings once, and cancelling it aborts the run and releases the one-run guard. When the stream closes, however it closes, the route's record store writes one Cyber test record; a failed write is logged and does not touch the stream. |
| `api/admin/security-records.get.ts` | Reads the confirmed email, builds the record store and calls `handleRecordsRequest`: 401 without a session, 403 for anyone but the administrator, and the stored records newest first without their case results. Sent `Cache-Control: private, no-store`. See [server/19-cyber-security.md](19-cyber-security.md). |
| `api/admin/security-records/[id].get.ts` | Calls `handleRecordRequest` with the id from the path: 401, 403, that route's full record with cases and the per-family tally, or 404 for an unknown or malformed id. Sent `Cache-Control: private, no-store`. |
| `api/admin/security-records/[id].delete.ts` | Calls `handleDeleteRecordRequest` with the id from the path: 401, 403, `{ deleted: true }`, or 404 for an unknown or malformed id. |
| `api/submission.post.ts` | Returns 401 when there is no session. With an `id`, returns that submission to the session student, 403 when it belongs to someone else, and 404 when it does not exist. Without an `id`, returns the session student's submissions. |

## Verified imports

- `turn.post.ts`: `shared/student-id`, `agents` (`agentsAndCoLearnerForTurn`), `course` (`defaultCourseId`), `storage/supabase-conversation-store`, `supabase-decision-log`, `supabase-daily-turn-allowance`, `supabase-evidence-store`, `supabase-mastery-store`, `supabase-quiz-answer-store`, `supabase-model-settings-store`, `supabase-verify-shield-store`, `supabase-unlock-store`, `supabase-course-store`, `supabase-activity-log`, `supabase-profile-store`, `supabase-submission-store`, `sandbox` (`createSubmissionSandbox`), `verify-shield` (`verifyShieldForTurn`), `code-version` (`currentCodeVersion`), `turn/handle-turn`.
- `api/submission.post.ts`: `shared/student-id`, `course` (`defaultCourseId`), `storage/supabase-submission-store`, `storage/submission-store` (`SubmissionRefusedError`, `SubmissionNotFoundError`).
- `student.post.ts`: `shared/student-id`, `course` (`defaultCourseId`), `storage/supabase-activity-log`, `supabase-course-store`, `supabase-mindmap-store`, `supabase-profile-store`, `supabase-student-file-store`, `student` (`handleStudent`, `SignInRequiredError`, `StudentRequestError`).
- `admin.post.ts`: `auth/staff-session-email` (`staffSessionEmail`), `admin/handle-admin` (`checkAdminRole`, `handleAdmin`, `handleConnectionTest`, `isConnectionTest`, `isRoleCheck` and the error classes), `course` (`defaultCourseId`), `storage/supabase-co-learner-run-log`, `supabase-course-store`, `supabase-decision-log`, `supabase-model-settings-store`, `supabase-staff-access-log`, `supabase-student-directory`, `supabase-verify-shield-store`.
- `staff/knowledge-tracing.get.ts`: `auth/staff-session-email`, `staff-review` (`handleKnowledgeTracing`, `StaffReviewError`), `storage/supabase-course-store`, `supabase-evidence-store`, `supabase-staff-review-store`, `supabase-staff-access-log`.
- `staff/conversation.get.ts`: `auth/staff-session-email`, `staff-review` (`handleStaffConversation`, `StaffReviewError`), `storage/supabase-course-store`, `supabase-staff-review-store`, `supabase-staff-access-log`.
- `staff/review.get.ts`: `auth/staff-session-email`, `staff-review` (`handleStaffReview`, `StaffReviewError`), `storage/supabase-staff-review-store`, `supabase-staff-access-log`.
- `admin/security-suite.get.ts`: `admin/handle-admin` (`SignInRequiredError`, `ProductOwnerRequiredError`), `auth/staff-session-email`, `cyber-security` (`handleSuiteRequest`, `InjectionSuiteInvalidError`).
- `admin/security-run.post.ts`: `agents` (`createConfiguredAgents`), `language-model` (`modelAddressLocked`, `resolveModelChoice`), `storage/supabase-model-settings-store`, `supabase-verify-shield-store`, `supabase-cyber-test-record-store`, `verify-shield` (`verifyShieldForTurn`), `auth/staff-session-email`, `cyber-security` (`handleRunRequest`, `injectionRunBudgetMs`, `InjectionRunInProgressError`, `InjectionSuiteInvalidError`, `runInjectionSuite`), `admin/handle-admin` (`SignInRequiredError`, `ProductOwnerRequiredError`), `shared/injection-suite` (type).
- `admin/security-records.get.ts`: `admin/handle-admin` (`SignInRequiredError`, `ProductOwnerRequiredError`), `auth/staff-session-email`, `cyber-security` (`handleRecordsRequest`), `storage/supabase-cyber-test-record-store`.
- `admin/security-records/[id].get.ts`: the same, with `cyber-security` (`handleRecordRequest`, `parseRecordId`, `CyberTestRecordNotFoundError`).
- `admin/security-records/[id].delete.ts`: the same, with `cyber-security` (`handleDeleteRecordRequest`, `parseRecordId`, `CyberTestRecordNotFoundError`).
- `turn.post.ts` names the course of the turn (`defaultCourseId`: every student is enrolled in the Python course in sprint 1), creates the stores of student data for that course, including the store of stored mastery (ADR 0008), and passes the Supabase course store, the course id and the running commit to the turn handler.
- Auto-imported, no import statement: `defineEventHandler`, `readBody`, `createError`, `sendStream`, `setResponseHeader`, `useRuntimeConfig`, `getRouterParam`.

## Tests

No test imports these files. `turn-endpoint.test.ts` tests `handle-turn.ts` directly, not the route.

- `turn.post.ts` passes optional bounded research only when server runtime configuration `agenticResearch` (`NUXT_AGENTIC_RESEARCH`) is `on`, `true` or `1`. The default is `off`; missing or other values keep legacy Standard retrieval. Browser input cannot enable it. Turning it off rolls back on the next configured server start.
