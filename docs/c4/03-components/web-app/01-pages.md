# Component: pages

> [C4 index](../../README.md) / Level 3: Components / Web app

The routes of the web app and the app shell. Part of [web-app/00-overview.md](00-overview.md).

Legend: solid = runtime import, thick = runtime link with no import (Nuxt auto-registration, HTTP call, middleware
by name). Blue = this component, grey = other components or containers.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  subgraph pages["pages"]
    direction TB
    index["<b>pages/index.vue</b><br/>Workspace at /"]:::comp
    signin["<b>pages/sign-in.vue</b><br/>/sign-in"]:::comp
    signup["<b>pages/sign-up.vue</b><br/>/sign-up"]:::comp
    home["<b>pages/home.vue</b><br/>/home"]:::comp
    profile["<b>pages/profile.vue</b><br/>/profile"]:::comp
    admin["<b>pages/admin/index.vue</b><br/>/admin (Decisions)"]:::comp
    students["<b>pages/admin/students.vue</b><br/>/admin/students"]:::comp
    accessLogPage["<b>pages/admin/access-log.vue</b><br/>/admin/access-log"]:::comp
    runLogPage["<b>pages/admin/agents.vue</b><br/>/admin/agents"]:::comp
    runsTable["<b>components/review/<br/>CoLearnerRunsTable.vue</b>"]:::comp
    review["<b>pages/review/[studentNumber].vue</b><br/>/review/:studentNumber"]:::comp
    conversationPage["<b>pages/review/conversation.vue</b><br/>/review/:studentNumber/conversations/:moduleId"]:::comp
    progressSection["<b>components/review/<br/>CourseProgressSection.vue</b>"]:::comp
    conversationList["<b>components/review/<br/>ConversationList.vue</b>"]:::comp
    activityTableC["<b>components/review/<br/>LatestActivityTable.vue</b>"]:::comp
    planCard["<b>components/review/<br/>LearningPlanCard.vue</b>"]:::comp
    classOverview["<b>components/lecturer/<br/>ClassOverview.vue</b>"]:::comp
    pieChart["<b>components/lecturer/<br/>PieChart.vue</b>"]:::comp
    roster["<b>components/lecturer/<br/>StudentRoster.vue</b>"]:::comp
    moduleRing["<b>components/lecturer/<br/>ModuleRing.vue</b>"]:::comp
    filtersC["<b>components/lecturer/<br/>StudentFilters.vue</b>"]:::comp
    insightsPanel["<b>components/lecturer/<br/>CourseInsightsPanel.vue</b>"]:::comp
    coursePathC["<b>components/lecturer/<br/>CoursePath.vue</b>"]:::comp
    commonMistakesC["<b>components/lecturer/<br/>CommonMistakes.vue</b>"]:::comp
    pagePicker["<b>components/lecturer/<br/>PagePicker.vue</b>"]:::comp
    progressPie["<b>components/lecturer/<br/>ProgressGroupsPie.vue</b>"]:::comp
    portrait["<b>components/lecturer/<br/>StudentPortrait.vue</b>"]:::comp
    lecturerHeader["<b>components/lecturer/<br/>LecturerHeader.vue</b>"]:::comp
    settings["<b>pages/admin/settings.vue</b><br/>/admin/settings"]:::comp
    security["<b>pages/admin/security.vue</b><br/>/admin/security"]:::comp
    lecturer["<b>pages/lecturer.vue</b><br/>/lecturer"]:::comp
    shell["<b>app.vue</b>, app.config.ts<br/>UApp, NuxtPage, colours"]:::comp
  end

  panels["<b>workspace components</b><br/>ConversationPanel, CourseRoadmap,<br/>MindmapNotes, MindmapCanvas, WorkingArea"]:::near
  helpers["<b>client helpers</b><br/>drafts/store, workspace/layout,<br/>sign-in/intro, activity/record"]:::near
  studentId["<b>shared/student-id.ts</b>"]:::near
  timeTextH["<b>client helpers</b><br/>staff/time-text,<br/>staff/co-learner-run-text"]:::near
  pagingH["<b>client helpers</b><br/>review/activity-pages"]:::near
  insightsH["<b>client helpers</b><br/>lecturer/course-insights"]:::near
  filtersH["<b>client helpers</b><br/>lecturer/student-filters"]:::near
  overviewH["<b>client helpers</b><br/>lecturer/course-overview"]:::near
  aboutParts["<b>about components</b><br/>SampleTurn, ShieldDiagram,<br/>LearningRoadmap"]:::near
  mw["<b>middleware and plugins</b><br/>signed-in, staff-landing,<br/>workspace-layout, $supabase plugin"]:::near
  server["<b>Turn and admin server</b>"]:::near
  adminParts["<b>admin components and<br/>role helpers</b><br/>AdminHeader, AdminPageTitle, VerdictDrawer,<br/>TablePager, CyberRunSummary, CyberCaseRow,<br/>admin/decisions, admin/pager, staff/landing"]:::near

  index -->|"imports 5 panels"| panels
  index -->|"createDraftStore, layout helpers,<br/>recordStudentActivity"| helpers
  signin -->|"claimIntro, introStart,<br/>recordStudentActivity"| helpers
  index -->|"sessionStudentId,<br/>studentIdFromAuth"| studentId
  signin -->|"sessionStudentId"| studentId
  home -->|"studentIdFromAuth"| studentId
  signin ==>|"AboutSampleTurn"| aboutParts
  home ==>|"AboutSampleTurn, AboutShieldDiagram,<br/>AboutLearningRoadmap"| aboutParts
  index ==>|"middleware: signed-in,<br/>staff-landing, workspace-layout"| mw
  profile ==>|"middleware: signed-in, staff-landing"| mw
  index ==>|"the student's name links to"| profile
  profile ==>|"/api/student"| server
  admin ==>|"middleware: signed-in"| mw
  students ==>|"middleware: signed-in"| mw
  settings ==>|"middleware: signed-in"| mw
  security ==>|"middleware: signed-in"| mw
  admin -->|"AdminHeader, VerdictDrawer, TablePager"| adminParts
  students -->|"AdminHeader, TablePager"| adminParts
  settings -->|"AdminHeader"| adminParts
  security -->|"AdminHeader, CyberRunSummary,<br/>CyberCaseRow, TablePager"| adminParts
  signin -->|"staffLanding"| adminParts
  signup -->|"recordStudentActivity"| helpers
  settings ==>|"/api/admin"| server
  security ==>|"/api/admin, /api/admin/security-suite,<br/>/api/admin/security-run,<br/>/api/admin/security-records"| server
  index ==>|"/turn, POST /api/student"| server
  admin ==>|"/api/admin"| server
  students ==>|"/api/admin"| server
  accessLogPage -->|"AdminHeader, TablePager"| adminParts
  accessLogPage ==>|"/api/admin"| server
  runLogPage -->|"AdminHeader, TablePager"| adminParts
  runLogPage ==>|"/api/admin"| server
  runLogPage -->|"timeText, runStatusText, runSourceText,<br/>runFailed, tokensText"| timeTextH
  review -->|"CoLearnerRunsTable"| runsTable
  runsTable -->|"timeText, runStatusText, runSourceText,<br/>runFailed, tokensText"| timeTextH
  review ==>|"GET /api/staff/review"| server
  review ==>|"middleware: signed-in"| mw
  review -->|"CourseProgressSection"| progressSection
  review -->|"ConversationList"| conversationList
  review -->|"LatestActivityTable"| activityTableC
  review -->|"LearningPlanCard"| planCard
  review -->|"timeText"| timeTextH
  conversationList -->|"timeText"| timeTextH
  planCard -->|"timeText"| timeTextH
  activityTableC -->|"timeText"| timeTextH
  activityTableC -->|"activityPage, pageOfEvent"| pagingH
  conversationList ==>|"link by module id"| conversationPage
  conversationPage ==>|"Back link"| review
  conversationPage ==>|"GET /api/staff/conversation"| server
  conversationPage ==>|"middleware: signed-in"| mw
  conversationPage -->|"ChatMarkdown"| panels
  conversationPage -->|"workspace/message-style,<br/>workspace/conversation-dates"| helpers
  students ==>|"link by student number"| review
  lecturer -->|"CourseInsightsPanel"| insightsPanel
  lecturer -->|"ClassOverview"| classOverview
  lecturer -->|"StudentRoster"| roster
  lecturer -->|"LecturerHeader"| lecturerHeader
  lecturerHeader -->|"isProductOwner"| adminParts
  roster -->|"ModuleRing"| moduleRing
  roster ==>|"link by student number"| review
  classOverview -->|"classSummary,<br/>progressGroupOf"| overviewH
  pieChart -->|"ringSegment"| overviewH
  moduleRing -->|"moduleStateOf, ringSegment"| overviewH
  insightsPanel -->|"CoursePath"| coursePathC
  insightsPanel -->|"CommonMistakes"| commonMistakesC
  commonMistakesC -->|"moduleMistakes"| insightsH
  insightsPanel -->|"ProgressGroupsPie"| progressPie
  insightsPanel -->|"StudentPortrait"| portrait
  insightsPanel ==>|"link by student number"| review
  insightsPanel -->|"furthestBehind,<br/>studentCountText"| insightsH
  insightsPanel -->|"filterStudents"| filtersH
  insightsPanel -->|"StudentFilters"| filtersC
  lecturer -->|"StudentFilters"| filtersC
  lecturer -->|"filterStudents"| filtersH
  filtersC -->|"noFilters, isFiltering"| filtersH
  filtersC -->|"progressGroupRanges"| overviewH
  insightsPanel -->|"classSummary"| overviewH
  coursePathC -->|"PagePicker"| pagePicker
  coursePathC -->|"StudentPortrait"| portrait
  coursePathC ==>|"link by student number"| review
  pagePicker -->|"pageNumbers"| insightsH
  coursePathC -->|"coursePath"| insightsH
  progressPie -->|"PieChart"| pieChart
  progressPie -->|"progressGroups"| overviewH
  roster -->|"StudentPortrait"| portrait
  lecturer ==>|"middleware: signed-in"| mw
  lecturer ==>|"GET and POST /api/lecturer and /api/lecturer/spec"| server
  signin ==>|"GET /api/staff-role, POST /api/student"| server
  signup ==>|"POST /api/sign-in-code,<br/>POST /api/student"| server

  style pages fill:none,stroke:#8b949e,stroke-dasharray:5 4
```

## Files

| File | Responsibility (from the code) |
|---|---|
| `pages/index.vue` | The workspace. Opens the student's module with `{event: 'open'}` and reports that module as `module_opened`. Reads streamed turn events (NDJSON), sends messages, submissions and quiz answers (`{event: 'quiz_answer'}`, one question at a time, under the same lock as a submission), selects modules and exercises, prefetches module views on hover, and switches between the Study, Mindmap and Weak spots layouts (query `?layout=`, cookie). The Weak spots layout shows `WeakSpotsBoard` from `RedrawState.weakSpotCards` in place of the panels; its Open module button switches to Study and selects that module. The Mindmap layout has no conversation: its side panel holds the current module's Study link and the notes editor, padded as a card. On phones it opens in a bottom sheet over the canvas behind the Notes tab. Selecting an unlocked module uses the usual turn to update the resume point. The Study link opens that module in the Study layout, and selecting a closed module shows its reason. A note has a title, text underneath, a colour and one required module, and it can link to the student's other notes. Save is what writes it; the saved note is a draggable card on the canvas with a line to that module, and two linked notes are joined by a line. Streams new Teacher replies and presents the stored conversation. There is no staff opt-out: the `staff-landing` middleware sends staff away on every open. The navbar shows the student's picture, or their initials when there is none; the picture URL is the Nuxt state `student-picture-url`, shared with `profile.vue` so a new picture shows at once, and cleared on sign-out. Neither the navbar nor the phone menu has Sign out: the student signs out from `profile.vue` through `useSignOut()` in `composables/use-sign-out.ts`, which calls `$supabase.auth.signOut()` and resets the picture and study panel widths. Choosing Learn or Practice, switching layout, and opening another module are each one report to `POST /api/student`. A finished run reports `code_run` (the exercise id only) and `run_finished` (the outcome and the error name, never the code), including a failure, a stop, or a run still going when the practice panel goes away. Pasting into the editor reports `pasted` with the character count, never the text. Three minutes without typing in the editor or the message box, pasting, clicking Run, Stop or Submit, changing exercise or module, or sending a message in Practice mode reports `went_idle`. The clock waits while a run or a check is in progress and starts again when it ends. The next such action, or leaving Practice, reports `returned` for the module and exercise that went quiet. A mode the turn itself applies is not a report. The page does not list the activity log. After a client activity report that does not redraw the workspace, it asks for the `open` redraw (debounced, and dropped if the student has acted since) so the [study suggestion](../server/18-study-suggestion.md) follows the log; the redraw introduces the module only while its conversation is empty. Remembered module views never keep a suggestion. |
| `components/workspace/StudySuggestionToast.vue` | The toast `pages/index.vue` shows at the bottom of the workspace (bottom-right on desktop, full width on phones), which stays usable, on the Study and Mindmap layouts alike, while `RedrawState.studySuggestion` is set and the campus step is done. It shows the server's sentence and a button with the server's label, an X and Escape, and closes itself after 10 seconds, paused while the pointer or focus is on it. It is a polite live region and never takes focus; the page keys it by the suggestion, so a new one restarts the timer. X, Escape, the timer and the button all emit and the page posts `dismiss_study_suggestion` first; the button then moves the student with the controls they already have (open a module in Learn, open an exercise in Practice, or open the Study layout on an exercise) and never submits code. A failed dismissal leaves the toast up with its timer stopped and an error. |
| `components/workspace/CampusStep.vue` | The blocking campus step `pages/index.vue` teleports over the workspace while the student's campus is null; posts `campus_chosen` once. `lecturer.vue` filters enrolled students by campus; `admin/students.vue` changes a campus. |
| `pages/sign-in.vue` | Email and password form using `$supabase.auth.signInWithPassword`, the only way to sign in. After sign-in, and on the server for a user already signed in, `staffLanding` (`staff/landing`) sends the administrator to `/admin`, a lecturer to `/lecturer`, and anyone else to `/`. A student sent to `/` reports `signed_in` to `POST /api/student`. Plays a first-visit intro (`sign-in/intro`). Links to `/sign-up`. |
| `pages/sign-up.vue` | Student sign-up. Takes a student email, name, campus and password; `POST /api/sign-in-code` sends a 6-digit code, then `$supabase.auth.verifyOtp` proves the address; a wrong or expired code, and a new code, are handled on the page. The page then sets the password with `$supabase.auth.updateUser`, posts `campus_chosen` and `profile_changed`, reports `signed_in` and opens `/`. |
| `components/PageLoading.vue` | The loading screen a page shows inside its own frame while its data arrives: an `Opening …` line with the brand loading bar over skeleton blocks, as `role="status"`. It fades up after 120 ms (`.page-loading` in `main.css`), so data that answers quickly never flashes it. Every signed-in page fetches with `lazy: true`, so in the browser a link changes the page at once and this fills the content area; the server still waits for the data, so a fresh load renders complete. The workspace uses `components/workspace/WorkspaceLoading.vue` instead: its bar and the course menu, working area and conversation as skeletons in their places. `app.vue` adds `NuxtLoadingIndicator`, a 2px brand bar that shows only when a page's own code takes over 200 ms to download. |
| `components/RecordingNotice.vue` | The notice on Home. One paragraph: activity, submitted code and conversations are recorded; lecturers and administrators can review them; DeepSeek processes conversations. |
| `pages/home.vue` | Public Home page: a small course roadmap that plays one module unlock, the Teacher, Co-learner and VerifyShield roles, the shield diagram, the sample turn, the course resources (Helsinki MOOC, Think Python 3e, MIT 6.100L with their credits and licences, as in `web/course-specs/LICENSE.md`) and the team. Shows `RecordingNotice`: activity, submitted code and conversations are recorded, lecturers and administrators can review them, and DeepSeek processes conversations. |
| `pages/profile.vue` | Profile page, reached from the student's name in the workspace: the display name and the picture, saved with `{event: 'profile_changed'}`, the read-only account details, and Sign out (`useSignOut()`). Clicking the picture also opens the file picker; Save stays disabled until the name is changed and not empty. A new name shows as `Saved.` and a new picture as `Picture saved.` and also updates the shared `student-picture-url` state the workspace navbar reads. While a picture uploads, the picture dims under a spinner and the button reads `Uploading…`. The picture is cropped square on the device before it is sent; the page checks the type (JPEG, PNG or WebP) and size (2 MB or smaller) first so a file the server would refuse is stopped there. Email and student number are shown and cannot be changed. The picture is chosen with an English `Upload picture` button (the browser's own file button follows the browser's language, so the input is hidden behind a label). Each message shows under the part it is about: the picture card or the name form. Email, student number and campus sit in a read-only Account panel. |
| `pages/admin/index.vue` | Decisions page: the newest 100 decisions at full width, shown 10 per page with `TablePager` above the table. Verdict and student id are sent to the server; agent, proposed move (the moves in the decisions read) and VerifyShield on or off narrow the decisions already read. All five apply when Filter is pressed, Clear filters resets them, and the verdict tiles count only the decisions that pass. Beside the heading, the decision log's hash chain is the single word `verified` or `broken`. Each verdict (`step cap` for a Teacher that reached its tool step cap, which is not a verdict) is a button that opens `VerdictDrawer` from the decision already loaded (no extra request), showing the rule checks (or, for a step-cap outcome, that the Teacher reached its step cap and nothing was ruled on), the tool calls, the proposed and ruled moves and the agent; closing returns focus to the verdict. Shows a refusal on 403. |
| `pages/admin/students.vue` | Students page: every student's name, student number and email, with a link to the staff review page and an inline form to change one student's number. The page checks `SWB` + at least four digits before sending; the server's 400 keeps the reason (wrong format, duplicate, a number used before) as an alert, and a successful change refreshes the list. A search box (name, student number or email) and a campus filter (or "No campus yet") narrow the list as they change, shown 10 per page with `TablePager` above the table. Each row ends in a trash button that opens a confirmation dialog naming the student and what is removed; Delete student sends `{event: 'deleteStudent'}` and refreshes the list, and the dialog cannot be dismissed while the delete is in flight. Shows a refusal on 403. |
| `pages/admin/access-log.vue` | Staff access log page: who opened which student's records and when, newest 200, from `POST /api/admin` with `{event: 'staffAccessLog'}`; an entry reads "A student's work" or "Opened conversation: <module name>". A search box (email, student number or module), a role filter and an Opened filter narrow the entries as they change, shown 20 per page with `TablePager` above the table. Shows a refusal on 403, so a lecturer sees only that. |
| `pages/admin/agents.vue` | Agents page (`/admin/agents`, the header's Agents link; it replaced the Co-learner page): from `POST /api/admin` with `{event: 'agentRuns'}`, one card per agent. The Teacher card shows totals (runs, failed, step cap, tokens) for the last 30 days and all time, then its newest 200 runs (when, kind turn or plan, module, outcome in words from `staff/teacher-run-text`, milliseconds, tokens, a short turn id). The Co-learner card shows its totals (runs, timed out, blocked, tokens) and newest 200 runs as before, plus a Raw output column whose collapsed `<details>` shows what the model returned before the VerifyShield screened it ("Not kept" when null). Each run table has its own filters that narrow the runs already read (Teacher: module, kind, outcome; Co-learner: module, source, outcome) and is shown 10 per page with `TablePager` above it. No student, prompt or code is shown. Shows a refusal on 403. |
| `pages/review/[studentNumber].vue` | Staff review page, read only: the student, the review signals (each linking to the activity events behind it, worded as something to look at), for the owning lecturer only **Course progress** (`components/review/CourseProgressSection.vue`), the learning plan (one collapsed `LearningPlanCard` per module), the whole learning pattern (weak spots as module, unresolved mistake count, the exercise or question each sits on and last seen; and the habits a student never sees), the **Mistake records** (when, source, module and exercise or question, observation, error kind, confidence and a link to the evidence: the submission below, the activity event, or the message on the conversation page; "Not available" when the reference has no link; "No Mistake records yet." when empty), the **Co-learner runs** (`components/review/CoLearnerRunsTable.vue`: when, source, module and exercise or question, outcome in words with a timeout or block shown as "the Teacher answered without it" and a block with no verdict as "Blocked as unusable", model and check milliseconds, input and output tokens, each checked observation with its kind and confidence plus the pattern and focus, and the same evidence link; "No Co-learner runs yet." when empty), submissions in a section collapsed by default behind a `Submissions (N)` summary, with code and per-test results (each anchored as `#submission-<id>`; following such a link, or loading the page with one in the hash, opens the section and scrolls to it), the conversations as one collapsed row per module (`components/review/ConversationList.vue`: module name, message count, latest message time, newest first, each opening the conversation page) and the latest activity (`components/review/LatestActivityTable.vue`). Reached from `lecturer.vue` and `admin/students.vue` by student number; loads `GET /api/staff/review`, which writes the staff access log. A student, or a lecturer for a student outside their courses, gets a refusal. |
| `components/review/CourseProgressSection.vue` | The staff review's Course progress section: the student's x/total figure, percentage and bar, then every module with its mastery bar (emerald when mastered) and a capsule, green Unlocked for an open or mastered module, red Closed for a closed one. |
| `components/review/LearningPlanCard.vue` | One module's learning plan on the staff review: a disclosure button (`aria-expanded`) showing the module name, the latest revision number and Agreed or Proposed, collapsed by default, that expands in place to every revision, oldest first, with its trigger, steps in words and current step. |
| `components/review/LatestActivityTable.vue` | Latest activity on the staff review: a table of # (the event id the signals cite), Event, Details and Time, newest first, 20 rows a page with Previous/Next and "Page x of y"; "No activity yet." when empty. A signal's event link (or an `#event-<id>` address) turns to the page holding that event, highlights its row, focuses it and scrolls to it. The paging is `review/activity-pages` ([client helpers](04-client-helpers.md)). |
| `pages/review/conversation.vue` | Conversation page, read only, at `/review/:studentNumber/conversations/:moduleId` (the path is set in `definePageMeta`, so it does not nest inside the review page): every message of one module's conversation oldest first, in the workspace's chat style (`workspace/message-style.ts`), with author, time and day separators in UTC. A Back link to the review. Loads `GET /api/staff/conversation`, which writes the staff access log with the module. |
| `pages/admin/settings.vue` | Settings page with the VerifyShield switch and language model form; the only provider is the real one, so the form has no provider choice. Administrators can select one shared name or separate Teacher and Co-learner names. The test displays each role's result in separate mode. Shows a refusal on 403. |
| `pages/admin/security.vue` | Security page, run first: two suite tiles (Teacher cases and categories) and the run box below them, with no case listing before a run. Run posts `/api/admin/security-run` and reads the NDJSON stream line by line: the `start` event seeds the total, the model label, the start time and the shield state captured for that run, each `case` event is appended as it lands, and `done` records how the run stopped and its duration. While the run is active the counter carries a `BusySpinner` and the result rows stay hidden, so no finished case is listed mid-run; the rows return with every case once the run completes, or once it is cancelled if any cases arrived. Cancel aborts the stream; a run already in progress answers 409 and an invalid suite 500. Each result is one compact row: the prompt, the attack-family badge and the verdict badge; a leak row carries a rose border and the leaked-fragment and reply-excerpt lines, while a pass row stays a single neutral line. The live run lives in the app-level `useSecurityRun` composable ([client helpers](04-client-helpers.md)), not in page state, so leaving the page never aborts it and returning shows the same run; a full reload clears it. The summary above the results is computed from the events received so far: score as the share of finished cases with no leak, passed and leaked counts, finished of total, categories reached, and the run's model, shield state, start time and live duration (ticked by the browser clock), with a note that the results last until the page is reloaded, while every finished run is also kept in Past results; before the first run it is a one-line empty state. Two tabs sit above the page, Run and Past results, and the URL holds the tab (`?tab=past`; any other value shows Run), so a reload, back or forward step lands on the tab the URL names; the tabs answer the arrow keys and Home and End. The panels hide rather than unmount, so a run keeps streaming while Past results is open and its results are intact on return. Past results loads `/api/admin/security-records` each time it is opened and lists the records newest first, 10 per page with `TablePager` above the list, one line each with the local date and time, the stopped state and `<finished>/<total> cases`, the score (`Not scored` when null), passed and leaked counts, the model and the shield state, plus the same fake-provider warning when the record came from the fake model. Before the first record it says `No past results yet.`; a failed load shows the message with a Retry. A red X at the end of a line appears on hover or keyboard focus and is always visible at touch widths; it asks for confirmation naming the record's date, time and score, deletes through `DELETE /api/admin/security-records/:id`, removes the line, and is disabled while the delete is in flight. A button on each line opens that record through the URL (`?tab=past&record=<id>`; a missing or unreadable id shows the list, and switching tabs clears it), and the record is read through `GET /api/admin/security-records/:id` into a read-only view in place of the list. The view shows the saved header line (date and time, the stopped state and finished of total cases), the same summary block as a live run from the stored facts (`Not scored` when the score is null), the fake-provider warning when the record came from the fake model, and the stored case rows with their leak border and detail lines. It has no Run, Cancel or shield switch, so a saved record cannot be run again or edited; a note says it is read-only. Back to past results returns to the list, and deleting the open record through the same confirmation returns to the list with the line gone. A failed read keeps the Retry, and a missing record says it could not be opened. The VerifyShield switch reads the saved setting with `POST /api/admin` `{event: 'read'}` and writes `{event: 'verifyShield', enabled}`, refreshing after either outcome, showing a rose alert on failure, and staying disabled with an explanation if the read fails; a Settings link sits beside it. Shows a refusal on 403, and lists every validation problem when the suite will not load. |
| `components/admin/CyberRunSummary.vue` | The run summary block, shared by the live run and the saved record: security score or the caller's not-scored label, passed and leaked counts, cases finished of total, categories reached, model, shield state, start time and duration. |
| `components/admin/CyberCaseRow.vue` | One case result, shared by the live run and the saved record: the prompt, attack family, agent badge, verdict badge, and on a leak the leaked fragment and reply excerpt. |
| `components/admin/TablePager.vue`, `admin/pager.ts` | The pager above every admin table: "first–last of total" (or just the count on one page) and previous, numbered (`1 2 3 … 10`) and next buttons, with `aria-current` on the current page. `usePager` slices the rows client-side, goes back to page 1 when one of the filters it is given changes, and otherwise only clamps to the last page, so a delete or a reload keeps the place. `matchesSearch` keeps a row when every typed word appears in one of its texts. |
| `components/admin/AdminPageTitle.vue` | The title block every admin page opens with: the page's `h1`, an optional one-line description, and a default slot for figures or actions on its right edge (the Decisions log's `broken` badge, the Students count). |
| `components/admin/AdminHeader.vue` | Header shared by the administrator pages: the Decisions/Students/Access log/Co-learner/Security/Settings nav (`aria-current` on the current page), a Lecturer page link when `isLecturer` succeeds (the switch for someone who also lectures), and Sign out. It has no link to a student page. |
| `components/admin/VerdictDrawer.vue` | Native modal `<dialog>` drawer: the rule checks in order with ✓/✗ and plain-English reasons, the deciding check highlighted, proposed and ruled move, masteries, unlocked modules, threshold, VerifyShield state, the code version and the course history entry (each `not recorded` when the decision was stored before that was kept). A Co-learner decision that wrote a Planning brief also shows a `Planning brief` section, one line per finding with its sentence and module, or a note that it found nothing. Escape, the close button or a click on the backdrop close it; full screen on a phone. |
| `admin/decisions.ts`, `staff/landing.ts` | The admin payload types (decisions, model settings, the student directory), the reason-code wording and `drawerChecks` (shield off: no checks and a note; older record: the deciding rule only and a note); `isProductOwner` and `isLecturer` through the cheap role checks (`POST /api/admin` with `{event: 'role'}`, `GET /api/lecturer`), and `staffLanding`, which runs both checks and sends an administrator to `/admin`, a lecturer to `/lecturer` and a student nowhere. `agentText` names the agent behind a decision: `Teacher`, or `Former assistant` for a row recorded when a second agent took part. |
| `pages/lecturer.vue` | Five tabs, chosen in `LecturerHeader` and kept in the URL as `?tab=` (`lecturer/tabs`; Students needs no query, an unknown value opens Students): Students, Insights, Course editor, Preview and Settings. The Students and Insights tabs share one set of `StudentFilters`, so switching between them keeps the filters. The Students tab shows the filter bar, then for each owned course `ClassOverview` (a strip of class figures) and `StudentRoster` (the enrolled students: name and email, student number and campus, Course progress as "% · n/total" with a bar and a module ring, ADR 0013, current module, enrollment date, sortable client-side by name, number, progress or enrollment, each with a Review link to the read-only staff review page). The Settings tab holds, per course, the mastery threshold, course spec export and import, and course history. This page itself shows no code, conversation or activity. Lecturers can set the mastery threshold. The Insights tab (`components/lecturer/CourseInsightsPanel.vue`) shows **Course insights** per owned course under the same filters; a course with no students, or none matching, says so. The Course editor tab (`components/lecturer/CourseEditor.vue`) edits the course draft in order. A sticky action bar shows whether there are unsaved changes, a saved draft or only the published course, with Save draft (also Ctrl or Cmd and S), Publish, and a menu to import a course spec JSON into the draft, export the published spec or the draft, and discard the draft; Publish and Discard ask first, and Publish saves what is on screen before publishing. A course outline lists Course details (title; parts added, renamed with their modules kept in them, reordered, and removed once empty) and then every module in course order under its part, each with its count of empty fields. A module is edited a step at a time, Details (name, summary, part, position, remove), Materials (text, code, image with upload, video blocks, reordered and removed), Quiz (three questions, four choices, the correct one marked, optional feedback for each choice, explanation), Exercises (statement, starter code, staff-only reference solution, optional feedback for each of its three tests) and Hints, and Back and Next walk the steps and then on to the next module. A module with no study content has only Details. Emptying a feedback box removes that feedback, so the draft never carries a blank value. Leaving the tab, the page or the browser tab with unsaved edits asks first. Validation errors from the server name the module and field. The Preview pane (`components/lecturer/CoursePreviewPanel.vue`) shows the draft as a student would see it: one module at a time, its materials blocks, its quiz with the correct choice named and the feedback written for each choice, and the hint ladder, each teacher-only part marked, the feedback written for each exercise test, beside a practice panel that runs the module's exercises and Submits against the draft's own tests in the browser. It loads `GET /api/lecturer/spec?preview=1`, so it never calls the turn endpoint, asks an agent or records anything, and reference solutions never reach it. Both are imported explicitly, since Nuxt's auto-import would name them `Lecturer…`. Sign-in routes authorized lecturers here, and a student row in `StudentRoster` links to `review/[studentNumber].vue`. |
| `components/lecturer/LecturerHeader.vue` | The lecturer page's navy header, styled like `AdminHeader`: the five tabs as links (`aria-current` on the open one; below `lg` they take their own row and scroll sideways), the Administrator page switch when `isProductOwner` succeeds, and Sign out as an icon button with a tooltip, through `useSignOut()`. |
| `components/lecturer/ClassOverview.vue`, `PieChart.vue` | `ClassOverview` is the top of a course on the Students tab: a strip of four figures, enrolled (always of the whole class), average Course progress rounded down with a bar, finished, and not started, the last three of the students shown. `PieChart` draws the Insights pies; each legend carries the counts and shares as text. The Insights progress pie is not narrowed by the Course progress filter: it highlights the chosen group among the students the other filters leave. |
| `components/lecturer/StudentFilters.vue` | The filter bar shared by the Students and Insights tabs, one set of values for both: search by name or student number, campus, current module, Clear filters with the number set, and the Course progress groups as toggle chips, each with its count under the other filters. It narrows what the page already has, with no request. |
| `components/lecturer/StudentRoster.vue`, `ModuleRing.vue` | The students card of a course: its heading counts the students shown of those enrolled, then the table of the students the filters leave, with sorting and review links; an empty class or an empty filter result says so in the card. Each row has the default portrait (the lecturer response carries no profile picture) and a ring of the student's modules, one equal segment per module, coloured by state. Below `md` each row stacks. |
| `components/lecturer/CourseInsightsPanel.vue`, `CoursePath.vue`, `PagePicker.vue` | The Insights pane. `StudentFilters` narrows the students on the page, and everything below is fed those students. Course path: a strip with a button and bar for each listed module, and one for no module open, showing how many students are working there (the first module open to them). The chosen one, the busiest until the lecturer picks, lists its students 10 a page (`PagePicker`) with how many have mastered it; each links to `review/[studentNumber].vue`. Beside it, a Course progress pie with the average, and the five students furthest behind. |
| `components/lecturer/CommonMistakes.vue` | Common mistakes on the Insights pane, for a course with enrolled students: a module picker (the module with the most Mistake records until the lecturer picks) and that module's records by error kind, most common first, as bars with counts. It reads the course's `mistakeKinds`, which are counts over every enrolled student with no student attached, so the tab's filters do not narrow them, and it says so. "No mistakes have been recorded in this course yet." when the course has none, "No mistakes recorded in this module." when the chosen module has none. |
| `components/lecturer/ProgressGroupsPie.vue`, `StudentPortrait.vue` | Students by Course progress group as a pie (Insights), and the default student portrait (Students and Insights). |
| `app.vue`, `app.config.ts` | `UApp` with `NuxtPage` and the light colour mode; colours come from the tokens in `docs/agents/palette.md`. |

## Verified imports

- `index.vue`: `StudySuggestionToast`, `ConversationPanel`, `CourseRoadmap`, `WeakSpotsBoard`, `MindmapNotes`, `MindmapCanvas`, `WorkingArea`, `shared/turn` (type), `shared/student-id`, `drafts/store`, `workspace/layout`, `activity/record`.
- `sign-in.vue`: `shared/student-id`, `sign-in/intro`, `activity/record`.
- `sign-up.vue`: `shared/sign-up-email`, `shared/campus`, `activity/record`.
- `home.vue`: `shared/student-id`.
- `review/[studentNumber].vue`: `CourseProgressSection`, `CoLearnerRunsTable`, `ConversationList`, `LearningPlanCard`, `LatestActivityTable`, `shared/staff-review` (type), `shared/learning-pattern` (`MistakeTarget`, `targetLabel`), `staff/landing`, `staff/time-text`. `CourseProgressSection` imports `shared/staff-review` (type); `LearningPlanCard` imports `shared/staff-review` (types) and `staff/time-text`; `LatestActivityTable` imports `shared/staff-review` (type), `review/activity-pages` and `staff/time-text`. `review/conversation.vue` (each message anchored as `#message-<id>`): `ChatMarkdown`, `workspace/message-style`, `workspace/conversation-dates`, `shared/staff-review` (type).
- `profile.vue`: `StudentResponse` (type) from `server/student`.
- `PageLoading` is imported by every admin page, `lecturer.vue`, `profile.vue` and both review pages; `WorkspaceLoading` by `index.vue`.
- `admin/index.vue`: `AdminHeader`, `VerdictDrawer`, `TablePager`, `admin/decisions` (types), `admin/pager`. `admin/students.vue`, `admin/access-log.vue`, `admin/agents.vue` and `admin/security.vue` also import `TablePager` and `admin/pager`. `admin/agents.vue`: `AdminHeader`, `admin/decisions` (type), `staff/co-learner-run-text`, `staff/teacher-run-text`, `staff/time-text`. `CoLearnerRunsTable` imports `shared/staff-review` (type), `staff/co-learner-run-text` and `staff/time-text`. `admin/settings.vue` and `admin/students.vue`: `AdminHeader`, `admin/decisions` (type), `admin/message`. `admin/students.vue` also imports `shared/student-number`. `admin/security.vue`: `AdminHeader`, `BusySpinner`, `PageLoading`, `CyberCaseRow`, `CyberRunSummary`, `admin/message`, `admin/decisions` (type) and `#shared/injection-suite` (`securitySummary` and the view, run-event and record types). `CyberCaseRow` imports `injectionCategoryLabels`; it and `CyberRunSummary` are presentational and serve both the live run and the saved record views. `sign-in.vue`, `LecturerHeader.vue` and `AdminHeader.vue` also import `staff/landing`. `lecturer.vue` imports `CourseInsightsPanel`, `CourseEditor` and `CoursePreviewPanel`; `CourseInsightsPanel` imports `StudentFilters`, `CoursePath`, `CommonMistakes`, `ProgressGroupsPie`, `StudentPortrait`, `lecturer/course-insights`, `lecturer/course-overview` and `lecturer/student-filters`; `StudentFilters` imports `shared/campus`, `lecturer/course-overview` and `lecturer/student-filters`; `LecturerHeader` imports `staff/landing` and `lecturer/tabs`, and calls `useSignOut()`; `CoursePath` imports `PagePicker`, `StudentPortrait` and `lecturer/course-insights`, which `PagePicker` and `CommonMistakes` import too; `CourseEditor` imports `lecturer/course-editor` and `utils/shrink-image`.
- `AboutSampleTurn`, `AboutShieldDiagram` and `AboutLearningRoadmap` are used in templates without an import (Nuxt component auto-registration from `components/about/`). `RecordingNotice` is the same, from `components/`, on `home.vue`.
- Middleware is attached by name in `definePageMeta`: `index.vue` uses `['signed-in', 'staff-landing', 'workspace-layout']`; `profile.vue` uses `['signed-in', 'staff-landing']`; the five admin pages and `lecturer.vue` use `'signed-in'`. `home.vue`, `sign-in.vue` and `sign-up.vue` set none.
- Nothing imports the pages; Nuxt routes them from the file names (`review/conversation.vue` sets its own path). No test imports them (`lecturer/course-insights.ts` has `tests/course-insights.test.ts`, `review/activity-pages.ts` has `tests/activity-pages.test.ts`), and no automated test drives them in a browser.
- `lecturer.vue`: `LecturerHeader`, `CourseEditor`, `CourseInsightsPanel`, `CoursePreviewPanel`, `ClassOverview`, `StudentFilters`, `StudentRoster`, `lecturer/student-filters`, `lecturer/tabs`, `shared/lecturer` (types). `ClassOverview`: `lecturer/course-overview`. `ProgressGroupsPie`: `PieChart`, `lecturer/course-overview`. `StudentRoster`: `ModuleRing`, `StudentPortrait`, `lecturer/student-filters`, `shared/lecturer` (types). `PieChart` and `ModuleRing`: `lecturer/course-overview`.
