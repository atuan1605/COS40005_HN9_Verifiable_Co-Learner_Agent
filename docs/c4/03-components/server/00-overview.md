# C4 Level 3: Components of the Turn and admin server

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

Component-level view of `web/server/` and `web/shared/`. Every arrow below was checked against a real
`import` statement (script over `web/server`, `web/shared`, `web/app`, `web/tests`: 503 runtime imports
inside the repo — 446 relative and 57 through a Nuxt alias — 0 unresolved).

Legend: solid arrow = runtime import (the code is called). Thick arrow = runtime link with no import (HTTP call).
Blue = component in this server, grey = another container, brown = external, teal = database.
Type-only imports are erased at build time, so they are listed in the table below instead of drawn.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  classDef ext fill:#8a5a00,stroke:#5c3c00,color:#ffffff
  classDef db fill:#0f766e,stroke:#0a4f4a,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  spa["<b>Web app</b><br/>browser"]:::near

  subgraph server["Turn and admin server"]
    direction LR
    routes["<b>routes</b><br/>HTTP endpoints"]:::comp
    turn["<b>turn</b><br/>Turn orchestration"]:::comp
    shield["<b>verify-shield</b><br/>VerifyShield: rules and switch"]:::comp
    course["<b>course</b><br/>Modules, study content, roadmap"]:::comp
    studentModel["<b>student-model</b><br/>Evidence ledger, mastery"]:::comp
    agents["<b>agents</b><br/>Teacher, moves and prompts"]:::comp
    coLearner["<b>co-learner</b><br/>Learning context,<br/>Mistake analysis,<br/>Planning brief"]:::comp
    agentTools["<b>agent-tools</b><br/>get_student_mastery, tool trace"]:::comp
    lm["<b>language-model</b><br/>Real model, choice"]:::comp
    storage["<b>storage</b><br/>Store interfaces and<br/>Supabase versions"]:::comp
    admin["<b>admin</b><br/>Administrator handler"]:::comp
    cyber["<b>cyber-security</b><br/>Injection suite and its run"]:::comp
    sysEval["<b>sys-eval</b><br/>Evaluation sets, pass rules<br/>and runner"]:::comp
    lecturer["<b>lecturer</b><br/>Lecturer handler"]:::comp
    student["<b>student</b><br/>Profile and reported actions"]:::comp
    activity["<b>activity recorder</b><br/>Append-only activity log"]:::comp
    staffReview["<b>staff-review</b><br/>Review of one student, signals"]:::comp
    sandbox["<b>sandbox</b><br/>Re-runs a submission"]:::comp
    pattern["<b>learning-pattern</b><br/>Weak spots, errors,<br/>attempts, rungs, study time"]:::comp
    plan["<b>daily-plan</b><br/>Today's items and<br/>what is done"]:::comp
    suggestion["<b>study-suggestion</b><br/>The one next step<br/>from the activity log"]:::comp
    passage["<b>passage-search</b><br/>Indexes the Extra Materials<br/>and searches their passages"]:::comp
    interview["<b>interview</b><br/>InterOn: locks, log,<br/>analysis claims"]:::comp
    interviewer["<b>interviewer</b><br/>Asks the questions,<br/>writes the analysis"]:::comp
    assistant["<b>assistant</b><br/>Helps the lecturer<br/>write the course"]:::comp
    help["<b>help</b><br/>Contacts"]:::comp
    myCourses["<b>my-courses</b><br/>A student's enrolled courses"]:::comp
    shared["<b>shared</b><br/>Session helpers, types"]:::comp
  end

  image["<b>Sandbox image</b><br/>CPython container"]:::near

  auth["<b>Supabase Auth</b>"]:::ext
  db[("<b>Postgres</b>")]:::db
  llm["<b>LLM provider</b>"]:::ext
  indexCommand["<b>extra-materials:index</b><br/>Developer command"]:::near
  embed["<b>embed</b><br/>Supabase Edge Function, gte-small"]:::ext

  spa ==>|"POST /turn, POST /api/student,<br/>POST /api/submission, POST /api/admin/* (one per area),<br/>GET /api/admin/security-suite,<br/>POST /api/admin/security-run,<br/>GET and DELETE /api/admin/security-records,<br/>/api/admin/sys-eval-*"| routes
  routes -->|"handleTurn, streamTurn"| turn
  routes -->|"one handler per area"| admin
  routes -->|"handleSuiteRequest,<br/>handleRunRequest"| cyber
  cyber -->|"handleTurn"| turn
  cyber -->|"runCases, evalRunGuard"| sysEval
  routes -->|"handleEvalRunRequest"| sysEval
  sysEval -->|"handleTurn"| turn
  sysEval -->|"researchOperation"| agents
  sysEval -->|"createEdgeEmbed"| passage
  cyber -->|"courseFromSpec"| course
  cyber -->|"injectionCategoryIds,<br/>injectionCategoryLabels"| shared
  cyber -.->|"type: Agents"| agents
  routes -->|"GET /api/lecturer · handleLecturer"| lecturer
  routes -->|"GET /api/staff/review · handleStaffReview<br/>GET /api/staff/conversation · handleStaffConversation<br/>GET /api/staff/knowledge-tracing · handleKnowledgeTracing"| staffReview
  staffReview -->|"defaultCourseId, moduleName"| course
  staffReview -->|"courseProgress"| shared
  admin -->|"moduleName"| course
  staffReview -.->|"StaffReviewStore, StaffAccessLog, DecisionLogStore"| storage
  staffReview -->|"traceMastery, masteryParametersFor"| studentModel
  staffReview -->|"hintRung, materialsStretches"| pattern
  routes -->|"handleStudentInterview,<br/>handleLecturerInterviews,<br/>handleStaffInterviews"| interview
  interview -->|"createConfiguredInterviewer"| interviewer
  turn -->|"interviewInProgress"| interview
  interview -->|"Supabase stores"| storage
  interview -->|"moduleStandings"| studentModel
  interview -->|"isLecturer"| lecturer
  interview -->|"reviewAccess"| staffReview
  interviewer -->|"checkInterviewQuestion,<br/>checkInterviewAnalysis"| shield
  interviewer -->|"createRealLanguageModel,<br/>resolveModelChoice"| lm
  routes -->|"POST /api/lecturer/assistant ·<br/>handleAssistant"| lecturer
  routes -->|"createConfiguredAssistant"| assistant
  lecturer -->|"parseAssistantRequest"| assistant
  assistant -->|"spec schemas"| course
  assistant -->|"createRealLanguageModel,<br/>resolveModelChoice"| lm
  routes -->|"handleStudent"| student
  routes -->|"GET /api/help · handleHelp"| help
  help -.->|"CourseContactStore"| storage
  routes -->|"GET /api/my-courses · handleMyCourses"| myCourses
  myCourses -.->|"store interfaces"| storage
  myCourses -->|"moduleStandings"| studentModel
  myCourses -->|"defaultCourseId,<br/>canonicalModuleId"| course
  myCourses -->|"courseProgress"| shared
  student -->|"isNoteColour"| shared
  storage -->|"activityPayload"| activity
  lecturer -.->|"LecturerStore"| storage
  lecturer -->|"indexes Extra Materials"| passage
  routes -->|"agentsAndCoLearnerForTurn"| agents
  routes -->|"createSupabase...Store"| storage
  routes -->|"verifyShieldForTurn"| shield
  routes -->|"sessionStudentId;<br/>student route also sessionEmail"| shared
  routes -->|"defaultCourseId"| course
  turn -->|"decide, checkMistakeAnalysis"| shield
  turn -->|"defaultCourseId, course helpers,<br/>studyModule"| course
  turn -->|"createMemoryCourseStore"| storage
  storage -->|"courseFromSpec"| course
  turn -->|"moveKey, roleTable,<br/>submissionCheckForResult"| agents
  turn -->|"learningContext, planningBrief,<br/>planningBriefMove, readMastery"| coLearner
  agents -->|"createConfiguredCoLearner,<br/>analysisRequest"| coLearner
  coLearner -->|"gatherLearningPattern"| pattern
  coLearner -->|"readCheckedChat"| storage
  coLearner -->|"checkMistakeAnalysis"| shield
  coLearner -->|"submissionCheckForResult,<br/>asData, dataRule"| agents
  turn -->|"createAgentTools"| agentTools
  agents -->|"maxToolSteps"| agentTools
  agentTools -.->|"type: ModelTool"| lm
  turn -->|"estimateCourse, standingFor,<br/>createMemoryEvidenceStore"| studentModel
  turn -->|"couldNotCheck"| sandbox
  turn -->|"learningPattern"| pattern
  turn -->|"dailyPlanCandidates,<br/>dailyPlanStepViews"| plan
  turn -->|"chooseStudyStep,<br/>visibleStudySuggestion"| suggestion
  suggestion -->|"canonicalModuleId"| course
  shield -->|"dailyPlanStepLimit"| plan
  routes -->|"createSubmissionSandbox"| sandbox
  sandbox ==>|"InvokeFunction in Sydney,<br/>or docker run locally"| image
  turn -->|"createMemoryQuizAnswerStore"| storage
  storage -->|"mergeObservations"| studentModel
  admin -->|"resolveModelChoice"| lm
  admin -->|"verifyShieldEnabled"| shield
  shared -->|"Verifies the session claims with"| auth
  storage -->|"supabase-js, secret key"| db
  agents -->|"materialsText"| shared
  agents -->|"createRealLanguageModel,<br/>resolveModelChoice"| lm
  lm -->|"AI SDK, HTTPS"| llm
  agents -->|"Teacher research:<br/>search"| passage
  indexCommand -->|"indexExtraMaterials"| passage
  turn -->|"createSupabasePassageSearch"| passage
  passage ==>|"Texts to vectors, HTTPS"| embed
  passage -->|"supabase-js, secret key"| db

  style server fill:none,stroke:#8b949e,stroke-dasharray:5 4
```

## Components

| Component | Path | Detail |
|---|---|---|
| routes | `web/server/routes/`, `web/server/api/` | [server/01-routes.md](01-routes.md) |
| turn | `web/server/turn/` | [server/02-turn.md](02-turn.md) |
| verify-shield | `web/server/verify-shield/` | [server/03-verify-shield.md](03-verify-shield.md) |
| course | `web/server/course/` | [server/04-course.md](04-course.md) |
| student-model | `web/server/student-model/` | [server/05-student-model.md](05-student-model.md) |
| agents | `web/server/agents/` | [server/06-agents.md](06-agents.md) |
| co-learner | `web/server/co-learner/` | [server/21-co-learner.md](21-co-learner.md) |
| language-model | `web/server/language-model/` | [server/07-language-model.md](07-language-model.md) |
| storage | `web/server/storage/` | [server/08-storage.md](08-storage.md) |
| admin | `web/server/admin/` | [server/09-admin.md](09-admin.md) |
| cyber-security | `web/server/cyber-security/` | [server/19-cyber-security.md](19-cyber-security.md) |
| sys-eval | `web/server/sys-eval/` | [server/25-sys-eval.md](25-sys-eval.md) |
| lecturer | `web/server/lecturer/` | [server/10-lecturer.md](10-lecturer.md) |
| student | `web/server/student/` | [server/11-student.md](11-student.md) |
| activity recorder | `web/server/activity-recorder/` | [server/12-activity-recorder.md](12-activity-recorder.md) |
| agent-tools | `web/server/agent-tools/` | [server/13-agent-tools.md](13-agent-tools.md) |
| sandbox | `web/server/sandbox/` | [server/14-sandbox.md](14-sandbox.md) |
| staff-review | `web/server/staff-review/` | [server/15-staff-review.md](15-staff-review.md) |
| learning-pattern | `web/server/learning-pattern/` | [server/16-learning-pattern.md](16-learning-pattern.md) |
| daily-plan | `web/server/daily-plan/` | [server/17-daily-plan.md](17-daily-plan.md) |
| learning-plan | `web/server/learning-plan/` (old module plans, read only) | [server/17-daily-plan.md](17-daily-plan.md) |
| study-suggestion | `web/server/study-suggestion/` | [server/18-study-suggestion.md](18-study-suggestion.md) |
| passage-search | `web/server/passage-search/` | [server/20-passage-search.md](20-passage-search.md) |
| interview | `web/server/interview/` | [server/22-interview.md](22-interview.md) |
| interviewer | `web/server/interviewer/` | [server/23-interviewer.md](23-interviewer.md) |
| assistant | `web/server/assistant/` | [server/27-assistant.md](27-assistant.md) |
| help | `web/server/help/` | [server/24-help.md](24-help.md) |
| my-courses | `web/server/my-courses/` | [server/26-my-courses.md](26-my-courses.md) |
| shared | `web/shared/` | [shared.md](../shared.md) |

`server/request-error.ts`, `server/api-route.ts` and `server/injection-suite-asset.ts` are the route shell shared by every endpoint ([routes](01-routes.md)).

## Type-only imports (not drawn)

| From | To | What |
|---|---|---|
| turn | shared, agents, verify-shield, co-learner, student-model, storage, activity recorder, sandbox, learning-pattern, daily-plan, study-suggestion | `RedrawState` and friends; `Agents`, `Move`, contexts; `Proposal`, `TurnSnapshot`, `Verdict`; `CoLearner`, `ActivityAnalysis`, `ChatAnalysis`, `PlanningBrief`, `BriefModule`; `CourseEstimate`, `CourseStanding`, `EvidenceStore`; `ConversationStore`, `DecisionLogStore`, `DailyTurnAllowance`, `SubmissionStore`, `DailyPlanStore`; `ActivityRecorder`; `Sandbox`, `SandboxReport`; `LearningPattern`; `DailyPlanStep`; `StudyStep` |
| student | activity recorder, storage, shared, staff | `ActivityRecorder`, `ActivityEventType`; `MindmapStore`, `MindmapRecord`, `ProfileStore`, `StudentFileStore`; `NoteColour`, `Department`; `staffRole` |
| my-courses | shared, storage, student-model | `MyCourse`, `MyCoursesResponse`; `ConversationStore`, `CourseContactStore`, `CourseStore`; `EvidenceStore`, `MasteryStore`, `UnlockStore` |
| verify-shield | agents, daily-plan | `Move`, `RoleTable` |
| course | shared, verify-shield, student-model | `RoadmapModule`; `CourseScope`; `CourseStanding` |
| agents | shared, language-model, storage, learning-pattern, co-learner | `ExerciseCheck`, `PracticeTestResult`, `ReadingSuggestion`, `RunOutput`, `ModuleMaterials`, `ModuleState` (in `contexts.ts`); `LanguageModel`, `ModelSettings`; `ModelSettingsStore`; `DailyPlanStepKind`; `LearningContext` (in `contexts.ts`) |
| co-learner | agents, course, language-model, learning-pattern, storage, verify-shield, shared | `submissionCheckForResult`, `asData`, `dataRule`, `AnsweredQuizResult` (through `index.ts`); `Course`, `QuizQuestion`, `StudyModule`; `ModelTokenUsage`, `StructuredModelResult`; `LearningPattern`; `QuizAnswerRow`, `SubmissionStore`, `MistakeAnalysisStore`, `MistakeAnalysisRun`; `DiagnosticActivity`, `DiagnosticMessage`, `MistakeAnalysisVerdict`; `MistakeAnalysis`, the analysis schemas, `ReadingSuggestion` |
| storage | verify-shield, student-model, language-model, activity recorder, learning-pattern, daily-plan, learning-plan, co-learner | `VerifyShieldStore`; `EvidenceStore`, `EvidenceRow`, `TimedObservation`; `ModelSettings`, `ModelSettingsStore`; `ActivityRecorder`; `LearningPattern`; `DailyPlan`; `LearningPlan`, `PlanStep`, `PlanStepKind`; `PlanningBrief` (in the decision log) |
| daily-plan | shared | `DailyPlanStepView` |
| study-suggestion | activity recorder, course, shared | `ActivityRow`; `Course`; `StudySuggestionAction`, `StudySuggestionView` |
| admin | storage, language-model, verify-shield | `DecisionLogStore`, `ModelSettingsStore`, `StaffAccessLog`, `CourseStore`; `ModelSettings`; `VerifyShieldStore` |
| cyber-security | agents, sandbox, shared | `Agents`; `Sandbox`; `InjectionSuiteView`, `InjectionAgent`, `InjectionCategoryId`, `InjectionRunEvent`, `InjectionCaseEvent`, `InjectionRunProvider` |
| staff-review | storage, shared, student-model, learning-pattern, course | `StaffReviewStore`, `StaffAccessLog`, `DecisionLogStore`, `CourseStore`; `StaffReview`, `KnowledgeTrace` and their parts; `traceMastery`, `masteryParametersFor`, `EvidenceStore`, `TimedObservation`; `hintRung`, `materialsStretches`; `moduleName`, `defaultCourseId` |

language-model imports nothing from agents: agents passes it the proposal schema as an argument, so the move set is
known only to agents. The Co-learner and the VerifyShield name only each other's analysis check
(`checkMistakeAnalysis`, one way); the Co-learner reads `submissionCheckForResult` from agents while agents builds it
with `createConfiguredCoLearner`; those pairs are function-level cycles, reached only after both modules initialise,
so no component code runs at import time.

## Not imported by any runtime code

- `web/server/auth/demo-accounts.ts`: imported only by 12 tests. `supabase/seed.sql` repeats the same accounts by hand (its header comment says to keep them aligned).
- `web/server/python/node-runner.ts` and `node-worker.mjs`: imported only by `web/tests/sandbox/python-runner.test.ts`. See [web-app/05-python-runner.md](../web-app/05-python-runner.md).

## Nitro and Nuxt auto-imports (no import statement)

`defineEventHandler`, `readBody`, `createError`, `sendStream`, `setResponseHeader` and `useRuntimeConfig` are used
in `routes/`, `api/` and `shared/student-id.ts` without an import. They come from Nitro and h3.
