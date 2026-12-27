# C4 Level 2: Containers

> [C4 index](README.md) / Level 2: Containers

The application is one Nuxt 4 codebase (`web/`) that runs as two runtime containers: a browser
single-page app (with a Pyodide worker) and a Nitro server. Data and sign-in live in Supabase in Sydney.

Colours: blue is code in this repo, brown is an external system, teal is a database.

```mermaid
flowchart TB
  classDef person fill:#0b3d73,stroke:#082b52,color:#ffffff
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef ext fill:#8a5a00,stroke:#5c3c00,color:#ffffff
  classDef db fill:#0f766e,stroke:#0a4f4a,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  student(["<b>Student</b>"]):::person
  owner(["<b>Administrator</b>"]):::person
  lecturer(["<b>Lecturer</b>"]):::person

  subgraph sys["Verifiable Co-Learner"]
    direction TB
    spa["<b>Web app</b><br/>Nuxt 4, Vue 3, CodeMirror<br/>Workspace, chat, admin pages"]:::comp
    pyodide["<b>Python runner</b><br/>Pyodide in a Web Worker<br/>Runs code and tests"]:::comp
    server["<b>Turn and admin server</b><br/>Nuxt Nitro on Vercel, Sydney<br/>SSR, /turn, /api/admin/*,<br/>VerifyShield, mastery"]:::comp
    sandbox["<b>Sandbox</b><br/>Lambda in Sydney, or the<br/>local CPython image<br/>Re-runs a submission"]:::comp
    worker["<b>Co-learner worker</b><br/>Lambda colearner-worker, Sydney<br/>Analyses queued Learning events"]:::comp
    embed["<b>Embed function</b><br/>Supabase Edge Function<br/>Text to vectors, gte-small"]:::comp
  end

  queue["<b>Learning event queue</b><br/>SQS standard queue and<br/>dead-letter queue, Sydney"]:::ext

  auth["<b>Supabase Auth</b><br/>Accounts and sessions"]:::ext
  db[("<b>Postgres database</b><br/>Supabase in Sydney, RLS<br/>Conversations, evidence,<br/>decisions, settings")]:::db
  llm["<b>LLM provider</b><br/>OpenAI-compatible API"]:::ext
  cdn["<b>jsDelivr CDN</b><br/>Pyodide files"]:::ext

  student -->|"Studies in"| spa
  owner -->|"Reviews and configures on /admin"| spa
  lecturer -->|"Views owned courses on /lecturer"| spa
  spa -->|"Posts code and tests to"| pyodide
  spa -->|"Loads pages from, calls<br/>/turn, /api/student and /api/admin/* on"| server
  spa -->|"Signs in and out via"| auth
  pyodide -->|"Downloads the runtime from"| cdn
  server -->|"Verifies the session with"| auth
  server -->|"Reads and appends records in"| db
  server -->|"Sends passages and queries to,<br/>with the secret key"| embed
  server -->|"Requests moves and<br/>text from"| llm
  server -->|"Submits code and tests to"| sandbox
  server -->|"Sends Learning events to,<br/>when the switch is on"| queue
  queue -->|"Delivers batches of five to"| worker
  worker -->|"Reads records and writes<br/>runs and decisions in"| db
  worker -->|"Requests analyses from"| llm

  style sys fill:none,stroke:#8b949e,stroke-dasharray:5 4
```

## Containers

| Container | Technology | Responsibility |
|---|---|---|
| Web app | Nuxt 4, Vue 3, Nuxt UI, Tailwind 4, CodeMirror 6 | Renders the workspace (Study and Progress map layouts; the code still calls the second `mindmap`), chat, practice panel, profile, help contacts, the student sign-up page (`/sign-up`), lecturer editor and preview, About and admin pages. Keeps code drafts on the device and the mindmap with the account. Layout is a cookie. Code in `web/app/`. |
| Python runner | Pyodide 314, Web Worker | Executes the student's code for Run, and runs the tests in the browser when the student submits so the panel can show them at once. Loads the runtime from jsDelivr (`browser-worker.mjs`). Run and that browser check both refuse an import outside the approved list. The browser's counts are not evidence. Code in `web/app/python/`. |
| Sandbox | CPython 3.14 image (`sandbox/`), invoked as Lambda in Sydney on the deployed server | Re-runs a submission with the exercise's tests. The server records only that result (ADR 0010). No network, a fresh child process, and limits of 10 seconds, 512 MB and 64 KB. At most five submissions run at once. |
| Co-learner worker | Node.js 22 Lambda `colearner-worker` in Sydney, bundled from `web/server/co-learner-worker/` by `pnpm build:worker` | Consumes the Learning event queue while the administrator's Asynchronous Co-learner switch is on (ADR 0025). Its handler calls `processLearningEvents`, which reads the evidence or message back from Postgres and runs the same Co-learner analysis as the turn, writing the same run and decision. Failed items are reported to SQS for redelivery; after three receives an event moves to the dead-letter queue. Outside the VPC so it reaches Supabase and the model provider. |
| Learning event queue | SQS standard queue `colearner-learning-events`, dead-letter queue `colearner-learning-events-dead` | Holds Learning events: references only, never message, code or editor content (ADR 0022). The server may only send to it. |
| Embed function | Supabase Edge Function `embed` (Deno, `supabase/functions/embed`), in the same Supabase project | Turns texts into 384-dimension vectors with the built-in `gte-small`, for indexing the Extra Materials and for each Find (ADR 0026). Accepts the server's `sb_secret_` key and, for now, the project's legacy `service_role` key. The schema push workflow deploys it after the migrations. |
| Turn and admin server | Nuxt Nitro on Vercel in Sydney (`web/server/`, region `syd1`) | Also renders pages on the server (SSR) and checks the session before rendering `/sign-in` and `/`. API: `POST /turn` (streamed NDJSON), `POST /api/student`, `POST /api/admin/*` (one per area), `GET` and `POST /api/lecturer/materials`, `POST /api/lecturer/assistant`, `GET /api/admin/security-suite`, `POST /api/admin/security-run` (streamed NDJSON), `GET /api/admin/security-records`, `GET` and `DELETE /api/admin/security-records/:id`, `GET /api/admin/sys-eval-set`, `POST /api/admin/sys-eval-run` (streamed NDJSON), `GET /api/admin/sys-eval-records`, `GET` and `DELETE /api/admin/sys-eval-records/:id`, `POST /api/sign-in-code`, `GET /api/staff/review`, `GET /api/staff/conversation`, `GET /api/staff/knowledge-tracing`. Runs the turn handler, the student handler, the VerifyShield (`verify-shield/`), BKT mastery (`student-model/`), the course (built from the course spec it reads from the database) and the language-model layer. The activity log is written only through the activity recorder. A lecturer or administrator opens one student's records through the staff review, which writes the staff access log first for a lecturer; an administrator's own openings are not recorded (ADR 0009). |
| Postgres database | Supabase Postgres in Sydney (`ap-southeast-2`, project `itqerroaegphqacmivhv`) | Tables `interviews`, `interview_turns` and `interview_locks` (InterOn, server only), `courses` (each course's whole course spec plus an unpublished draft, teacher-only content included, and its Interview question count, readable only with the secret key), `students`, `conversations`, `messages`, `resume_points`, `evidence`, `submissions` (the code, per-test results and outcome of a sandbox check; the owning student can read a row, another student cannot), `quiz_answers` (each question's first answer), `quiz_retries` (the retries of a wrongly answered question, until one is right, ADR 0019), `module_masteries` (each student's stored mastery per module, ADR 0008), `assistant_usage` (the Assistant's calls, failures and tokens per day, server-only), `decisions` (hash-chained; `verify_decision_chain` names the first edited row), `extra_material_files` and `extra_material_passages` (the searchable index of the published Extra Materials, a pgvector column, server-only), `daily_turn_allowances` (at most 60 Teacher proposing turns and 100 Co-learner model calls per student per calendar day, server-only), `model_settings`, `verify_shield_settings`, `async_co_learner_settings` (the Asynchronous Co-learner switch, off by default), `activity_log`, `student_changes` (an administrator's changes of a Student number or campus, server-only), `staff_access_log` (who opened which student's records, append-only, server-only), `cyber_test_records` (one immutable row per Cyber test run, readable and deletable only by the product owner's routes), `sys_eval_records` (the same for the other SysEval sections), `mindmap_positions`, `mindmap_arrangement_resets`, `mindmap_notes`, `mindmap_links`. Written by the server with the secret key, which bypasses RLS. The ledgers (`evidence`, `quiz_answers`, `quiz_retries`, `activity_log`, `submissions`) are append-only. Position, note and link rows, and conversations and messages, are readable by the owning student; the server reads a student's messages through that student's session. Arrangement reset rows are server-only. Profile pictures live in the private Storage bucket `student-files`. Lecturer-uploaded course images live in the public bucket `course-images`, one folder per course, writable only by the course's owner. Student data carries a `course_id` where it belongs to a course. |
| Supabase Auth | Supabase | Email sign-in with a password only. `/sign-up` first proves the email address with a 6-digit email code (valid 5 minutes): Auth makes the account for a new address, and the page sets the password once the code is verified. `POST /api/sign-in-code` refuses a malformed address before asking Auth to send a code. A trigger on `auth.users` creates the matching `students` row, named from the email when no name is given. |
| LLM provider | OpenAI-compatible API | The Teacher proposes moves and renders approved replies. The Co-learner uses the same provider for bounded analysis of a failed Submission, failed Run, wrong Quiz answer or eligible student message. The Assistant answers a lecturer about their Course draft and proposes changes to it. |
| jsDelivr CDN | Public CDN | Serves the Pyodide runtime to the browser. |

## Notes

- `co_learner_runs` and `mistake_records` are server-only append-only Postgres tables. They hold analysis timing, outcome, the model's raw output (staff only) and accepted observations. `teacher_runs` is the Teacher's equivalent: one server-only row per proposing turn or plan, with timing, tokens, outcome and verdict. The VerifyShield's check on each Co-learner analysis is also a row in `decisions` (agent `co_learner`, verdict `allow`, `trim` or `block`).

- The VerifyShield, the agents, the language-model layer and the student model (evidence ledger and BKT estimate) are components inside the server
  container, not separate containers: they are not deployed on their own. See
  [server/00-overview.md](03-components/server/00-overview.md).
- Supabase Postgres and Supabase Auth are drawn as two elements for clarity but belong to the one
  external system "Supabase" in [01-context.md](01-context.md).
- `web/server/python/node-runner.ts` (Pyodide on the server) is imported only by
  `web/tests/sandbox/python-runner.test.ts`, so it is not drawn. The submission sandbox is the
  container above, not that runner.
- The browser never reads or writes the database. Verified: nothing under `web/app/` calls
  `supabase.from(...)` or creates its own client; the only browser use of `$supabase` is
  `signInWithPassword`, `signOut` and `getClaims`. All data access is in `web/server/storage/`.
  RLS also denies a signed-in student on `students` (`web/tests/live/students-boundary.test.ts`).
- The browser's `$supabase` client and the server's request client both use the publishable key;
  only the server's storage clients use the secret key.
- Deployment is in [04-deployment.md](04-deployment.md).
