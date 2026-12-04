# Component: activity recorder

The one way the server appends to the activity log. The student handler and the turn handler both receive the same recorder. A payload never keeps code, a draft or keystrokes. The log is not evidence, so it never changes mastery, and only the [staff review](15-staff-review.md) page lists it, to a lecturer or an administrator. The same interface reads one student's events back, oldest first (`forStudent`), for the [learning pattern](16-learning-pattern.md) and the [study suggestion](18-study-suggestion.md); the turn handler is the only server reader. Each `ActivityRow` carries the log's own `id` (a larger id is a later row; the database's identity column, a counter in memory) and the `courseId` the event was about, so a reader can keep one course's rows and order them as the log did.

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

`web/server/activity-recorder/index.ts` holds the event types, the payload filter and the in-memory log. The Supabase adapter is `web/server/storage/supabase-activity-log.ts`. Part of [server/00-overview.md](00-overview.md).

Legend: solid = runtime import, dashed = type-only import, thick = HTTP call with no import. Blue = this component, grey = other components, teal = database.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  classDef db fill:#0f766e,stroke:#0a4f4a,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  workspace["<b>pages/index.vue</b><br/>pages/sign-in.vue<br/>pages/sign-up.vue"]:::near
  studentRoute["<b>api/student.post.ts</b>"]:::near
  turnRoute["<b>routes/turn.post.ts</b>"]:::near
  student["<b>student/index.ts</b>"]:::near
  studentHandler["<b>student/handle-student.ts</b>"]:::near
  turn["<b>turn/handle-turn.ts</b>"]:::near
  adapter["<b>storage/supabase-activity-log.ts</b><br/>createSupabaseActivityLog"]:::near
  recorder["<b>activity-recorder/index.ts</b><br/>activityPayload,<br/>createMemoryActivityLog"]:::comp
  db[("<b>Postgres</b><br/>activity_log")]:::db

  workspace ==>|"POST /api/student"| studentRoute
  studentRoute -->|"createSupabaseActivityLog"| adapter
  turnRoute -->|"createSupabaseActivityLog"| adapter
  studentRoute -->|"handleStudent"| student
  student -->|"re-exports"| studentHandler
  turnRoute -->|"handleTurn, streamTurn"| turn
  studentHandler -.->|"type: ActivityRecorder,<br/>ActivityEventType"| recorder
  turn -.->|"type: ActivityRecorder"| recorder
  adapter -->|"activityPayload"| recorder
  adapter -.->|"type: ActivityRecorder"| recorder
  adapter -->|"insert"| db
```

## Events

| Type | Written by | Payload |
|---|---|---|
| `signed_in` | Student handler, reported from sign-in or sign-up when the student is sent to the workspace | `{}`, and the course is null |
| `module_opened` | Student handler, reported by the workspace after a module opens | `{ moduleId }` |
| `mode_switched` | Student handler, reported by the workspace | `{ mode }`: `learn` or `practice` |
| `layout_switched` | Student handler, reported by the workspace | `{ layout }`: `study` or `mindmap` |
| `code_run` | Student handler, reported by the workspace | `{ exerciseId }` only. A run still going when the practice panel goes away is included |
| `run_finished` | Turn for a current failed Run. Student handler for the other workspace reports. | `{ moduleId, exerciseId, eventId, outcome, errorType }`. Outcome is `completed`, `error`, `stopped` or `failed`. `errorType` is a Python error name or null. Raw error messages are shared with the current agents only. Old rows can omit `moduleId` and `eventId`. |
| `pasted` | Student handler, reported by the workspace | `{ exerciseId, characters }`. The character count only, never the pasted text |
| `went_idle` | Student handler, reported by the workspace | `{ moduleId, exerciseId }` after three minutes in Practice mode without typing, pasting, clicking Run, Stop or Submit, changing exercise or module, or sending a message. The clock waits while a run or a check is in progress |
| `returned` | Student handler, reported by the workspace | `{ moduleId, exerciseId }` for the place that went quiet, when activity resumes or the student leaves Practice mode |
| `submitted` | Turn, on a submission | Module, exercise, tests passed and tests total. Never the code |
| `quiz_answered` | Turn, on the first answer, an explicit practice answer, or a legacy repeat that changes the answer | Module, question and correctness. Practice carries `repeat: true` and an `eventId` for replay. A wrong answer eligible for diagnosis keeps its choice index and event id as proof of the current answer. The Quiz ledger stores the first answer. |
| `message_sent` | Turn, on a student message | Module, and whether the message quoted something. Never the text, the draft or a run |
| `note_created`, `note_changed`, `note_linked`, `note_unlinked`, `note_deleted` | Student handler | Ids only, never the note text |
| `mindmap_moved` | Student handler | The kind and id, `{ imported: true }` for a one-time import, or `{ reset: true }` when clearing saved positions |
| `profile_changed` | Student handler | Whether the name, the picture, editor observation or Teacher check-ins changed, and the new setting; never the picture |
| `editor_snapshot` | Turn handler, from the workspace while editor observation is on | `{ exerciseId, hash }`: the exercise and an eight character code hash, never the code. One hash is recorded once per student, course and exercise. A refused snapshot writes nothing. |
| `approach_written` | Turn handler | `{ moduleId, exerciseId }`: the student's message while the agreed plan's approach step was current. Never the words |
| `plan_agreed` | Turn handler | `{ moduleId }`: the student pressed Start |
| `idle_check_in` | Turn handler | `{ moduleId, exerciseId, sign, outcome }`: the Teacher was asked to check in after a quiet period, on the Support sign `sign` (`plan`, or `failure_run` with its exercise or question), and `outcome` is `delivered` or `silent`; a recorded failure sign is used. Any later activity other than going quiet ends that period |

A turn that opens or selects a module appends nothing. The workspace reports `module_opened` once that open has succeeded. A preview request on the student handler writes nothing. A rejected report writes nothing. A client report the handler does not recognise, or whose JSON is larger than 1024 characters, is refused and writes nothing. An exercise id on a run, a paste or a quiet-period report is an id of at most 80 letters, digits, underscores or hyphens.

## The table

`activity_log` columns: student, course (optional), event type, a JSON object payload, and `created_at`. The adapter does not send `created_at`; the database stamps the server time. `activityPayload` drops the keys `code`, `draft` and `keystrokes` before the in-memory log or the insert, and a check constraint rejects a payload that still has one of those keys. A partial unique index holds one `editor_snapshot` per student, course, exercise and hash; the adapter treats a duplicate as `replayed` and the turn writes nothing.

Row-level security is on with no policy. Insert and select are granted to the server role only. Update and delete are granted to nobody, including the server role. `anon` and `authenticated` cannot read, update or delete.

Home and the profile tell the student that their activity, submitted code and conversations are recorded, that their lecturers and administrators can review them, and that DeepSeek processes their conversations. The profile's Editor observation switch adds that, while it is on, draft code is sent after a pause in typing and analysed by DeepSeek, never kept and never changing mastery. No page lists the events. The student model does not import this component.

## Verified imports

- Runtime: `storage/supabase-activity-log.ts` imports `activityPayload` from `activity-recorder`. `student/index.ts` re-exports `handle-student.ts`, which is what `api/student.post.ts` imports.
- Type only: `storage/supabase-activity-log.ts` imports `ActivityRecorder`. `student/handle-student.ts` imports `ActivityRecorder` and `ActivityEventType`. `turn/handle-turn.ts` imports `ActivityRecorder` and calls `forStudent` for the learning pattern. The routes do not import this folder; they construct `createSupabaseActivityLog` and pass it in.
- Browser: `app/activity/record.ts` posts best-effort activity reports to `POST /api/student`. `pages/index.vue` reports `module_opened`, student-initiated `mode_switched`, `layout_switched` and `code_run`. A current failed Run queues a `run_finished` turn after any active request. When the exercise changes or the turn cannot be sent, the workspace reports activity alone with the same event id. A paste reports `pasted` with the character count. Three quiet minutes in Practice report `went_idle` after any Run or check finishes. The next activity or exit from Practice reports `returned` for the same place. While the profile's editor observation is on, the editor offers an `editor_snapshot` after five seconds without typing, at most once every thirty seconds per exercise and only when the hash changes, offering it again once a limit-only hold passes, and posts it to `POST /api/turn` with the exercise and hash and never the code. The sign-in and sign-up pages report `signed_in`. The course preview omits activity reports.
- Tests: `student-handler.test.ts` and `turn-endpoint.test.ts` use `createMemoryActivityLog`. `activity-log-migration.test.ts` runs the migration (and the note-with-first-link function) on PGlite, and `editor-snapshot-migration.test.ts` shows the event kind, the duplicate-hash index and the absence of any code column. `activity-mindmap-boundary.test.ts` checks the live project.
