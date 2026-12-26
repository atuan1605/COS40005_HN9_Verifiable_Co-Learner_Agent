# Component: shared

> [C4 index](../README.md) / Level 3: Components / Shared by both

`web/shared/`: code and types used by both the server and the browser. Part of
[server/00-overview.md](server/00-overview.md) and [web-app/00-overview.md](web-app/00-overview.md).

Legend: solid = runtime import, dashed = type-only import. Blue = this component, grey = users of it, brown = external.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  classDef ext fill:#8a5a00,stroke:#5c3c00,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  routes["<b>server routes</b><br/>turn.post, student.post"]:::near
  pagesmw["<b>web app</b><br/>3 pages and signed-in middleware"]:::near
  typeUsers["<b>server and web app</b><br/>type-only users of turn.ts"]:::near
  auth["<b>Supabase Auth</b>"]:::ext

  subgraph shared["shared"]
    direction TB
    studentId["<b>student-id.ts</b><br/>sessionStudentId, sessionEmail,<br/>studentIdFromAuth"]:::comp
    supabaseServer["<b>supabase-server.ts</b><br/>createRequestClient"]:::comp
    turnTypes["<b>turn.ts</b><br/>RedrawState and view types"]:::comp
    materials["<b>materials.ts</b><br/>materialsText, videoEmbed"]:::comp
    evalTypes["<b>sys-eval.ts</b><br/>sections, sets, run events,<br/>records"]:::comp
    injection["<b>injection-suite.ts</b><br/>categories, run events,<br/>securitySummary, metrics"]:::comp
  end

  prompts["<b>agents/prompts.ts</b>"]:::near
  video["<b>MaterialVideo.vue</b>"]:::near
  cyber["<b>server/cyber-security</b>"]:::near
  sysEvalServer["<b>server/sys-eval</b>"]:::near
  sysEvalPage["<b>admin/sys-eval components<br/>and app/sys-eval</b>"]:::near

  routes -->|"sessionStudentId,<br/>sessionEmail"| studentId
  pagesmw -->|"studentIdFromAuth,<br/>sessionStudentId"| studentId
  studentId -->|"createRequestClient"| supabaseServer
  supabaseServer -->|"@supabase/ssr, cookies"| auth
  studentId -->|"getClaims"| auth
  typeUsers -.->|"types"| turnTypes
  prompts -->|"materialsText"| materials
  video -->|"videoEmbed"| materials
  cyber -->|"injectionCategoryIds,<br/>injectionCategoryLabels,<br/>securitySummary"| injection
  cyber -.->|"type: SecurityMetrics"| injection
  sysEvalPage -->|"securitySummary,<br/>injectionCategoryLabels"| injection
  sysEvalPage -->|"sysEvalSectionIds, types"| evalTypes
  sysEvalServer -->|"isEvalSectionId, types"| evalTypes
  cyber -.->|"type: RunSelection"| evalTypes
  materials -.->|"type: MaterialBlock,<br/>ModuleMaterials"| turnTypes

  style shared fill:none,stroke:#8b949e,stroke-dasharray:5 4
```

## Files

| File | Responsibility |
|---|---|
| `campus.ts` | The four campuses, the `Campus` type and `isCampus`. |
| `department.ts` | The three departments, the `Department` type and `isDepartment`. Used by the profile page, `server/student/`, the profile and course contact stores, `help.ts` and, through `CourseContact`, `shared/my-courses.ts`. |
| `my-courses.ts` | `MyCourse` and `MyCoursesResponse`, the answer of `GET /api/my-courses`. Type only; `MyCourse` picks its course and lecturer fields from `help.ts`'s `CourseContact`; used by `server/my-courses/` and the My courses page. |
| `sign-up-email.ts` | The email format check `isSignUpEmail` and its message, used by the sign-up page and by the sign-in code handler. |
| `student-id.ts` | `studentIdFromAuth(client)` reads the signed-in user's id from the session claims (`getClaims`). `sessionStudentId(event)` and `sessionEmail(event)` do the same on the server from request cookies and return `null` when Supabase is not configured. Staff routes do not use `sessionEmail`; they read the confirmed email from the user record with the secret key. |
| `supabase-server.ts` | `createRequestClient(event, url, publishableKey)`: a Supabase server client that reads cookies from the request and writes refreshed ones to the response. |
| `turn.ts` | The screen state (`RedrawState`), roadmap, working area, conversation, trace and the `TurnEvent` stream, and what the workspace posts to `/turn` (`TurnRequestEvent`). Exports `TurnAgent` (the agent that proposes), `DecisionAgent` (the agent a stored decision names, which also covers rows recorded when a second agent took part) and `RuleCheck`. `MaterialBlock` is one materials block: text, code, diagram, image or video. `ExerciseCheck` is one exercise test: its name, expression and expected value, and the lecturer's optional `feedback`. |
| `error-kind.ts` | The six error kinds of a Mistake record (`errorKinds`, `ErrorKind`), with no runtime dependency so the browser can import them. Used by `mistake-analysis.ts` for its schema, by `lecturer.ts` for the per-module counts, by `server/lecturer/handle-lecturer.ts`, the lecturer stores and `app/lecturer/course-insights.ts`. |
| `co-learner-run-log.ts` | `CoLearnerRunLogEntry`, `CoLearnerRunTotals` and `CoLearnerRunOverview`: the administrator's Co-learner run log, one entry per run with its cost and outcome and no student or analysis, and totals for all time and the last 30 days. Type only; imports the `ReviewCoLearnerRun` type from `staff-review.ts`. Used by `server/admin/`, `server/storage/co-learner-run-log.ts` and `shared/admin.ts`. |
| `course-progress.ts` | `courseProgress(modules)` derives **Course progress** (mastered, total, percent rounded down) from module states, counting every module the course lists, with or without content. Imports only the `ModuleState` type from `turn.ts`. Used by `CourseRoadmap.vue`, `server/lecturer/handle-lecturer.ts`, `server/my-courses/handle-my-courses.ts` and `server/staff-review/handle-staff-review.ts`. |
| `materials.ts` | `materialsText` flattens a module's blocks for the Teacher prompt. `videoEmbed` returns a YouTube or Vimeo player address, or null so any other address stays a link. |
| `verify-shield-rules.ts` | The VerifyShield rules an administrator may adjust, their settings type and defaults, and the guards `isSwitchableRule` and `isHintStep`. Used by `server/verify-shield/`, `server/admin/`, `server/storage/`, `server/turn/` and the Rules page. |
| `admin.ts` | What the administrator's pages send to and read from `POST /api/admin/*`: one request and one response type per area. Type only; used by `server/admin/`, `server/storage/student-directory.ts`, `server/co-learner/learning-event.ts` and the admin pages, components and composable. |
| `model-settings.ts` | The model selection mode, masked administrator settings view and connection report. |
| `injection-suite.ts` | The injection suite as both sides see it: the eight category ids and their labels, the case and listing types, the run event types, `securitySummary`, which tallies a run's finished cases into a score, and the Security metrics contracts (`SecurityMetrics`, its window, score points, family rates and weaknesses). Forbidden fragments and reply text stay on the server. |
| `sys-eval.ts` | The SysEval contract of both sides: the section ids, a section's set, the run events, the selection a rerun sends, and the stored record. |

## Verified imports

- `student-id.ts` imports `supabase-server.ts` at runtime and, as types, `@supabase/supabase-js` and `h3`. It also uses `useRuntimeConfig`, which is auto-imported.
- `supabase-server.ts` imports `@supabase/ssr` and `h3`.
- Runtime importers of `student-id.ts`: `routes/turn.post.ts`, `app/middleware/signed-in.ts`, `app/pages/index.vue`, `home.vue`, `sign-in.vue`.
- `TurnAgent` and `RuleCheck` are used by VerifyShield and the turn handler; `DecisionAgent` by the decision log and the admin decisions view.
- Type-only importers of `turn.ts`: `course/course`, `course/course-spec`, `course/materials`, `agents/contexts`, `turn/`, `app/pages/index.vue`, seven workspace components (`ConversationPanel`, `CourseRoadmap`, `MaterialBlocks`, `PracticePanel`, `QuizPanel`, `MindmapCanvas`, `WorkingArea`), `app/python/protocol`, `app/mindmap/arrangement`. The browser files reach it through the Nuxt alias `#shared/turn`, `app/python/protocol` by relative path.
- Runtime importers of `materials.ts`: `agents/prompts.ts` (`materialsText`) and `MaterialVideo.vue` (`videoEmbed`). `materials.test.ts` tests `videoEmbed` and `diagramTheme`.
- Type-only importers of `model-settings.ts` are `server/language-model/model-choice.ts`, `connection-test.ts` and `index.ts`, `server/admin/`, `shared/admin.ts` and `app/pages/admin/settings.vue`.
- Runtime importers of `injection-suite.ts`: `server/cyber-security/injection-suite.ts` (`injectionCategoryIds`, `injectionCategoryLabels`), `server/cyber-security/handle-records.ts` (`securitySummary`), `server/cyber-security/security-metrics.ts` (`injectionCategoryIds`), `app/components/admin/sys-eval/SecuritySection.vue` and `PastResults.vue` (`securitySummary`), `app/sys-eval/case-log.ts` (`injectionCategoryLabels`), and both cyber-security tests (`injectionCategoryIds`, and `securitySummary` in `cyber-security-run.test.ts`). Type-only importers: `server/cyber-security/handle-suite.ts`, `handle-run.ts`, `handle-records.ts`, `handle-metrics.ts`, `security-metrics.ts` and `run-suite.ts`, `server/storage/cyber-test-record-store.ts`, `supabase-cyber-test-record-store.ts`, `api/admin/security-run.post.ts`, the three `api/admin/security-records*` routes (through the component), `api/admin/security-metrics.get.ts` (through the component), `cyber-security-records.test.ts`, `cyber-security-metrics.test.ts`, and the other files of `app/sys-eval/` and `components/admin/sys-eval/`. `index.ts` re-exports from `injection-suite.ts` and does not import `shared`; `fixture.ts` uses no shared type.
- No test imports `student-id.ts` or `supabase-server.ts`. `mindmap-arrangement.test.ts` imports `turn.ts`.

## Notes

- `student-id.ts` is imported from browser code and server code alike. The `event`-based functions are called only on the server (`import.meta.server` branches in the pages), the `studentIdFromAuth` one in both.
