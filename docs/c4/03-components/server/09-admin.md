# Component: admin

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

`web/server/admin/`, one handler per area of the administrator's pages, each with its own small request and response
(`shared/admin.ts`) and its own endpoint under `POST /api/admin/`. Every handler first calls `requireProductOwner`
(`administrator.ts`), the one guard, which the Cyber Security and SysEval handlers share. Part of
[server/00-overview.md](00-overview.md).

Legend: solid = runtime import, dashed = type-only import. Blue = this component, grey = other components.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  routes["<b>api/admin/*.post.ts</b><br/>settings, connection-test, decisions,<br/>students, staff-access, agent-runs,<br/>learning-event-queue, verify-shield-rules"]:::near
  adminRoute["<b>admin-route.ts</b><br/>adminRoute"]:::comp
  guard["<b>administrator.ts</b><br/>requireProductOwner, isProductOwner"]:::comp
  settings["<b>settings.ts</b><br/>handleSettings, handleConnectionTest"]:::comp
  shieldRules["<b>verify-shield-rules.ts</b><br/>handleVerifyShieldRules"]:::comp
  decisions["<b>decisions.ts</b><br/>handleDecisions"]:::comp
  students["<b>students.ts</b><br/>handleStudents"]:::comp
  access["<b>staff-access.ts</b><br/>handleStaffAccess"]:::comp
  runs["<b>agent-runs.ts</b><br/>handleAgentRuns"]:::comp
  queue["<b>learning-event-queue.ts</b><br/>handleLearningEventQueue"]:::comp
  names["<b>module-names.ts</b><br/>moduleNamer"]:::comp

  cyber["<b>cyber-security, sys-eval</b><br/>their request handlers"]:::near
  staff["<b>staff/staff-role.ts</b>"]:::near
  email["<b>auth/staff-session-email.ts</b>"]:::near
  choice["<b>language-model/index.ts</b>"]:::near
  shield["<b>verify-shield/index.ts</b>"]:::near
  course["<b>course/index.ts</b>"]:::near
  storage["<b>storage</b><br/>store types"]:::near
  coLearner["<b>co-learner/index.ts</b>"]:::near

  routes -->|"adminRoute"| adminRoute
  routes --> settings & shieldRules & decisions & students & access & runs & queue
  adminRoute -->|"staffSessionEmail"| email
  settings & shieldRules & decisions & students & access & runs & queue -->|"requireProductOwner"| guard
  cyber -->|"requireProductOwner"| guard
  staff -->|"isProductOwner"| guard
  settings -->|"resolveModelChoice,<br/>testConnection"| choice
  settings -->|"verifyShieldEnabled"| shield
  shieldRules -.->|"type: VerifyShieldRuleStore"| shield
  access & runs --> names
  names -->|"moduleName"| course
  settings & decisions & students & access & runs -.-> storage
  queue -.->|"type: EventQueue"| coLearner
```

## Behaviour (from the code)

| Endpoint and event | What happens |
|---|---|
| Who may call | No confirmed email: `SignInRequiredError` (401). Email not in the comma-separated `adminEmails`: `ProductOwnerRequiredError` (403). The route supplies the email from the user record. |
| `connection-test` | `handleConnectionTest` checks administrator access and uses the form's settings with the saved key when the field is blank. The report contains `reply` and `toolCall` for the Teacher and adds `coLearner` and `interviewer` for the separate models' structured responses, and `assistant` when the Assistant has a model name of its own. Each result has success, elapsed time and any failure message with the API key redacted. |
| `settings`, `save` | Validates the provider, keeps the saved key if the field is blank and writes one settings row. Shared is the default. Separate mode checks the Teacher, the Co-learner, the Interviewer and a named Assistant before writing any name. A blank Assistant name is kept blank, so it goes on using the Teacher's. Production requests use the existing `https://api.deepseek.com` address lock. |
| `settings`, `verifyShield` | Saves the on or off switch. |
| `verify-shield-rules` | `read` returns the adjustable rules switched off and the hint step; `rule` switches one, `hintStep` sets the step to 1 or 2, `reset` restores the defaults. A rule that always runs is refused with 400. |
| `settings`, `asyncCoLearner` | Saves the Asynchronous Co-learner switch (ADR 0025). Every settings response carries `asyncCoLearnerOn`, false unless saved on. |
| `learning-event-queue`, `read` | Reads the Learning event queue (the `EventQueue` the route builds from configuration): depth, the oldest event's age from CloudWatch, and the dead-letter count, as `learningEventQueue`. With no queue configured, or a read that fails, it is null and `learningEventQueueMessage` says why. |
| `learning-event-queue`, `redrive` | Starts an SQS message move task from the dead-letter queue back to the Learning event queue, then reads the queue as above. Refused when no queue is configured. Settings shows both in `LearningEventQueuePanel.vue`, under the Asynchronous Co-learner switch. |
| `students`, `studentNumber` | Checks the number against `isStudentNumber` in `shared/student-number.ts` (`SWB` + at least four digits, 400 with `studentNumberRule` otherwise) before reading the directory, then asks the store to change the number: an unknown student is 404, a number another student holds or one a student had before is 400. The store writes the change record with the acting administrator's email. |
| `students`, `deleteStudent` | Asks the student directory to delete the student and every record of theirs (404 if the student is unknown, 400 if `studentId` is missing) and answers with the students who remain. Only an administrator reaches it. The cascade lives in the database function `delete_student_records` ([storage](08-storage.md)). |
| `staff-access` | Returns `staffAccess`: the newest 200 openings of a student's records by lecturers (an administrator's own openings are not recorded, ADR 0009), with who, their role, the student number, what was opened and when; a conversation opening also carries the module's name from the course store (its id when the course no longer lists it). Only an administrator reaches it (the same 401/403 checks), so a lecturer or a student cannot read the log. |
| `agent-runs` | For the Agents page. Returns `teacherRuns` (`shared/teacher-run-log.ts`): the newest 200 Teacher runs, each with turn id, course, phase (`turn` or `plan`), module and its name, start time, `modelMs`, tokens, outcome (`ok`, `quiet`, `step_cap`, `failed`) and verdict, with `allTime` and `lastThirtyDays` totals (runs, failed, step cap, tokens) summed by `teacher_run_totals`. And `coLearnerRuns` (`shared/co-learner-run-log.ts`): the newest 200 Co-learner runs across every student and course, newest first, each with turn id, course, source, module and its name, start time, `modelMs`, `verificationMs`, input and output tokens, outcome (`ok`, `timeout`, `blocked`) and verdict and `rawOutput` (the model's output before the VerifyShield screened it), and `totals`: `allTime` over every stored run and `lastThirtyDays` over the 30 days before the call (runs, timed out, blocked, input and output tokens; an unreported count adds nothing). The totals come from the store's `totals(since)`, which the database sums, so they are not limited to the 200 runs listed. And `interviewer.totals`: the Interviews and the Interviewer's tokens over the same two spans, summed by `interviewer_usage_totals`. And `assistant.totals`: the Assistant's calls, failures and tokens over the same two spans, summed by `assistant_usage_totals`; `assistant` is null when they cannot be read, and the rest of the page still shows. None names a student or reads a checked analysis, evidence reference or prompt, so it writes no staff access log entry: a run's analysis is read on the student's review ([staff-review](15-staff-review.md)), which does. Only an administrator reaches it (the same 401/403 checks); every other call returns it empty and reads nothing. |
| `settings`, `read` | Returns the model settings with the API key masked and both switches; so does every settings write. |
| `decisions` | Returns up to 100 decisions filtered by verdict and student, and `chain`: `verified`, or `broken` with the first broken decision and why. The chain is checked only here. |
| Decisions by Student number | Each returned decision (`AdminDecision`) carries `studentNumber`, looked up at read time with the directory's `numbersOf` over the decisions' students; it is null for a deleted student, and absent when the request has no student directory, so an unknown student is never called deleted. The student filter takes a Student number or an account ID: a value in the Student number format (any case, trimmed) is turned into its account ID with `idOfNumber` before the log is read. A number nobody has reads nothing and answers `decisionFilterMessage` naming it ("No student has the Student number SWB9999."); without a student directory a number cannot be looked up, so it reads nothing and says the directory is unavailable. Otherwise that field is null. Anything else is passed on as an account ID. The decision log's rows, hashes and `chain` are untouched: the number is never stored on a decision. The chain's broken decision (`AdminChain`) is returned as stored plus its student's `studentNumber`, looked up the same way. |
| Directory reads | Only `students` lists the directory. The decisions' Student numbers are a narrow lookup of their own students. |

## Verified imports

- Runtime: `language-model` (`resolveModelChoice`, `modelAddressLocked`, `testConnection`, `UnusableSettingsError`; types `ModelSettings`, `ConnectionReport`), `verify-shield` (`verifyShieldEnabled`; type `VerifyShieldStore`), `course` (`moduleName`), `shared/student-number` (`isStudentNumber`, `studentNumberRule`).
- Type-only: `shared/model-settings` supplies `ModelMode` and the masked `ModelSettingsView`.
- Type only: `storage/decision-log`, `storage/model-settings-store`, `storage/student-directory` (`StudentDirectoryStore`, `AdminStudent`), `storage/staff-access-log` (`StaffAccessLog`, `StaffAccessRow`), `storage/course-store` (`CourseStore`), `storage/co-learner-run-log` (`CoLearnerRunLog`, `CoLearnerRunLogRow`), `shared/staff-review` (`StaffAccessEntry`), `shared/co-learner-run-log` (`CoLearnerRunOverview`, `CoLearnerRunTotals`).
- It never imports Supabase code; the route passes the stores in, including the student directory.
- Each decision it returns includes `ruleChecks` when the decision log recorded them, `brief` when the Co-learner wrote a Planning brief on that decision, and `research` when a Teacher plan or revision carried findings. The streamed state a student receives never carries the brief or the research.
- Each handler is imported by its route in `api/admin/`; the guard also by `cyber-security/`, `sys-eval/` and `staff/staff-role.ts`. Tests: `co-learner-run-log.test.ts` (the run log's entries, all-time and 30-day totals over more runs than are listed, no student or analysis field, no access log entry, refused for a lecturer, a student and no session), `admin-handler.test.ts`, which stubs `fetch` for the connection test so the reported messages are the ones a provider really sends, and which checks that the answer's chain is `verified` or `broken`.
