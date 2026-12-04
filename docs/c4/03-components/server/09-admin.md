# Component: admin

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

`web/server/admin/handle-admin.ts`, one file. The administrator's handler: it checks who is asking, then saves
the model choice, tests the connection, switches the VerifyShield, lists decisions, lists, renumbers or deletes students, lists the staff access log and lists both agents' run logs for the Agents page. Part of
[server/00-overview.md](00-overview.md).

Legend: solid = runtime import, dashed = type-only import. Blue = this component, grey = other components.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  route["<b>api/admin.post.ts</b>"]:::near
  handle["<b>admin/handle-admin.ts</b><br/>handleAdmin, handleConnectionTest"]:::comp
  choice["<b>language-model/index.ts</b>"]:::near
  shield["<b>verify-shield/index.ts</b>"]:::near
  decisionLog["<b>storage/decision-log.ts</b>"]:::near
  settings["<b>storage/model-settings-store.ts</b>"]:::near
  directory["<b>storage/student-directory.ts</b>"]:::near
  accessLog["<b>storage/staff-access-log.ts</b>"]:::near
  course["<b>course/index.ts</b>"]:::near
  runLog["<b>storage/co-learner-run-log.ts</b>"]:::near
  teacherLog["<b>storage/teacher-run-log.ts</b>"]:::near

  route -->|"handleAdmin, handleConnectionTest,<br/>isRoleCheck, isConnectionTest and error classes"| handle
  handle -->|"resolveModelChoice,<br/>testConnection, UnusableSettingsError"| choice
  handle -->|"verifyShieldEnabled"| shield
  handle -->|"moduleName"| course
  handle -.->|"type: ConnectionReport, DecisionLogStore"| decisionLog
  handle -.->|"type: ModelSettingsStore"| settings
  handle -.->|"type: StudentDirectoryStore"| directory
  handle -.->|"type: StaffAccessLog"| accessLog
  handle -.->|"type: CoLearnerRunLog"| runLog
  handle -.->|"type: TeacherRunLog"| teacherLog
```

## Behaviour (from the code)

| Step | What happens |
|---|---|
| Who may call | No confirmed email: `SignInRequiredError` (401). Email not in the comma-separated `adminEmails`: `ProductOwnerRequiredError` (403). The route supplies the email from the user record. |
| `role` event | `checkAdminRole`: the same 401/403 checks, then `{ productOwner: true }`. Reads no settings and no decisions; `api/admin.post.ts` routes it there before `handleAdmin`. |
| `testConnection` event | `handleConnectionTest` checks administrator access and uses the form's settings with the saved key when the field is blank. The report contains `reply` and `toolCall` for the Teacher and adds `coLearner` for the separate model's structured response. Each result has success, elapsed time and any failure message with the API key redacted. |
| `save` event | Validates the provider, keeps the saved key if the field is blank and writes one settings row. Shared is the default. Separate mode checks the Teacher and Co-learner before writing either name. Production requests use the existing `https://api.deepseek.com` address lock. |
| `verifyShield` event | Saves the on or off switch. |
| `asyncCoLearner` event | Saves the Asynchronous Co-learner switch (ADR 0025). Every response carries `asyncCoLearnerOn`, false unless saved on. |
| `learningEventQueue` event | Reads the Learning event queue (`request.learningEvents`, the `EventQueue` the route builds from configuration): depth, the oldest event's age from CloudWatch, and the dead-letter count, as `learningEventQueue`. With no queue configured, or a read that fails, it is null and `learningEventQueueMessage` says why. Other events do not read the queue. |
| `redriveLearningEvents` event | Starts an SQS message move task from the dead-letter queue back to the Learning event queue, then reads the queue as above. Refused when no queue is configured. Settings shows both in `LearningEventQueuePanel.vue`, under the Asynchronous Co-learner switch. |
| `studentNumber` event | Checks the number against `isStudentNumber` in `shared/student-number.ts` (`SWB` + at least four digits, 400 with `studentNumberRule` otherwise) before reading the directory, then asks the store to change the number: an unknown student is 404, a number another student holds or one a student had before is 400. The store writes the change record with the acting administrator's email. |
| `deleteStudent` event | Asks the student directory to delete the student and every record of theirs (404 if the student is unknown, 400 if `studentId` is missing) and answers with the students who remain. Only an administrator reaches it. The cascade lives in the database function `delete_student_records` ([storage](08-storage.md)). |
| `staffAccessLog` event | Returns `staffAccess`: the newest 200 openings of a student's records by staff, with who, their role, the student number, what was opened and when; a conversation opening also carries the module's name from the course store (its id when the course no longer lists it). Only an administrator reaches it (the same 401/403 checks), so a lecturer or a student cannot read the log. Every other call returns it empty and reads nothing. |
| `agentRuns` event (also `coLearnerRuns`, which returns the Co-learner half only) | For the Agents page. Returns `teacherRuns` (`shared/teacher-run-log.ts`): the newest 200 Teacher runs, each with turn id, course, phase (`turn` or `plan`), module and its name, start time, `modelMs`, tokens, outcome (`ok`, `quiet`, `step_cap`, `failed`) and verdict, with `allTime` and `lastThirtyDays` totals (runs, failed, step cap, tokens) summed by `teacher_run_totals`. And `coLearnerRuns` (`shared/co-learner-run-log.ts`): the newest 200 Co-learner runs across every student and course, newest first, each with turn id, course, source, module and its name, start time, `modelMs`, `verificationMs`, input and output tokens, outcome (`ok`, `timeout`, `blocked`) and verdict and `rawOutput` (the model's output before the VerifyShield screened it), and `totals`: `allTime` over every stored run and `lastThirtyDays` over the 30 days before the call (runs, timed out, blocked, input and output tokens; an unreported count adds nothing). The totals come from the store's `totals(since)`, which the database sums, so they are not limited to the 200 runs listed. Neither names a student, and neither reads a checked analysis, evidence reference or prompt, so it writes no staff access log entry: a run's analysis is read on the student's review ([staff-review](15-staff-review.md)), which does. Only an administrator reaches it (the same 401/403 checks); every other call returns it empty and reads nothing. |
| Every other call | Returns the model settings with the API key masked, the current shield state, up to 100 decisions filtered by verdict and student, and `chain`: `verified` or `broken`. The broken row's id is not in the answer. |
| Decisions by Student number | Each returned decision (`AdminDecision`) carries `studentNumber`, looked up at read time with the directory's `numbersOf` over the decisions' students; it is null for a deleted student, and absent when the request has no student directory, so an unknown student is never called deleted. The student filter takes a Student number or an account ID: a value in the Student number format (any case, trimmed) is turned into its account ID with `idOfNumber` before the log is read. A number nobody has reads nothing and answers `decisionFilterMessage` naming it ("No student has the Student number SWB9999."); without a student directory a number cannot be looked up, so it reads nothing and says the directory is unavailable. Otherwise that field is null. Anything else is passed on as an account ID. The decision log's rows, hashes and `chain` are untouched: the number is never stored on a decision. The chain's broken decision (`AdminChain`) is returned as stored plus its student's `studentNumber`, looked up the same way. |
| Directory reads | `students` is empty unless the body's `event` is `students`, `studentNumber`, `campus` or `deleteStudent`, so no other call lists the directory. The decisions' Student numbers are a narrow lookup of their own students only. |

## Verified imports

- Runtime: `language-model` (`resolveModelChoice`, `modelAddressLocked`, `testConnection`, `UnusableSettingsError`; types `ModelSettings`, `ConnectionReport`), `verify-shield` (`verifyShieldEnabled`; type `VerifyShieldStore`), `course` (`moduleName`), `shared/student-number` (`isStudentNumber`, `studentNumberRule`).
- Type-only: `shared/model-settings` supplies `ModelMode` and the masked `ModelSettingsView`.
- Type only: `storage/decision-log`, `storage/model-settings-store`, `storage/student-directory` (`StudentDirectoryStore`, `AdminStudent`), `storage/staff-access-log` (`StaffAccessLog`, `StaffAccessRow`), `storage/course-store` (`CourseStore`), `storage/co-learner-run-log` (`CoLearnerRunLog`, `CoLearnerRunLogRow`), `shared/staff-review` (`StaffAccessEntry`), `shared/co-learner-run-log` (`CoLearnerRunOverview`, `CoLearnerRunTotals`).
- It never imports Supabase code; the route passes the stores in, including the student directory.
- Each decision it returns includes `ruleChecks` when the decision log recorded them, `brief` when the Co-learner wrote a Planning brief on that decision, and `research` when a Teacher plan or revision carried findings. The streamed state a student receives never carries the brief or the research.
- Imported by `api/admin.post.ts`. Tests: `co-learner-run-log.test.ts` (the run log's entries, all-time and 30-day totals over more runs than are listed, no student or analysis field, no access log entry, refused for a lecturer, a student and no session, read for no other call), `admin-handler.test.ts`, which stubs `fetch` for the connection test so the reported messages are the ones a provider really sends, and which checks that the answer's chain is `verified` or `broken` with no hash and no broken-row id.
