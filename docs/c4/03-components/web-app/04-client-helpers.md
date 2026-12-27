# Component: client helpers

> [C4 index](../../README.md) / Level 3: Components / Web app

Small files in `web/app/` that hold logic and per-device state. Most are framework-free. `activity/record.ts` posts with Nuxt's `$fetch` and imports nothing else. Part of
[web-app/00-overview.md](00-overview.md).

Legend: solid = runtime import, dashed = type-only import. Blue = this component, grey = users of it, brown = browser storage.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  classDef ext fill:#8a5a00,stroke:#5c3c00,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  index["<b>pages/index.vue</b>"]:::near
  coursesPage["<b>pages/courses.vue</b>"]:::near
  signin["<b>pages/sign-in.vue</b>"]:::near
  signup["<b>pages/sign-up.vue</b>"]:::near
  practice["<b>PracticePanel.vue</b>"]:::near
  canvas["<b>MindmapCanvas.vue</b>"]:::near
  chatmd["<b>ChatMarkdown.vue</b>"]:::near
  chatPanel["<b>ConversationPanel.vue</b>"]:::near
  convPage["<b>pages/review/conversation.vue</b>"]:::near
  mwlayout["<b>middleware/workspace-layout.ts</b>"]:::near
  reviewPage["<b>pages/review/[studentNumber].vue</b>"]:::near
  reviewParts["<b>components/review/</b><br/>ConversationList,<br/>DailyPlanCard, LearningPlanCard,<br/>CoLearnerRunsTable"]:::near
  activityTableC["<b>LatestActivityTable.vue</b>"]:::near
  overviewParts["<b>components/lecturer/</b><br/>ClassOverview, ProgressGroupsPie,<br/>PieChart, ModuleRing, StudentFilters"]:::near
  insights["<b>components/lecturer/</b><br/>CourseInsightsPanel,<br/>CoursePath, PagePicker, StudentRoster"]:::near
  filterParts["<b>pages/lecturer.vue,</b><br/>CourseInsightsPanel,<br/>StudentFilters, StudentRoster"]:::near
  turnTypes["<b>shared/turn.ts</b>"]:::near
  ls[("<b>localStorage</b>")]:::ext
  cookie[("<b>cookie</b><br/>workspace-layout")]:::ext

  subgraph helpers["client helpers"]
    direction TB
    drafts["<b>drafts/store.ts</b><br/>createDraftStore, draftAfterSwitch"]:::comp
    arr["<b>mindmap/arrangement.ts</b><br/>Legacy import and canvas maths"]:::comp
    layout["<b>workspace/layout.ts</b><br/>Study and Mindmap layout ids"]:::comp
    turnClient["<b>turn/turn-client.ts</b><br/>createTurnClient, emptyTurnView"]:::comp
    phonePanel["<b>workspace/phone-panel.ts</b><br/>phonePanelAfter"]:::comp
    panelTabs["<b>workspace/panel-tabs.ts</b><br/>tabAfterKey"]:::comp
    practiceView["<b>workspace/practice-view.ts</b><br/>practiceViewAfter, resultMark, checkHeadline"]:::comp
    messageBox["<b>workspace/message-box.ts</b><br/>messageBoxKeyAction, messageBoxHeight"]:::comp
    find["<b>workspace/find.ts</b><br/>/find hint and card rules"]:::comp
    askButtonH["<b>workspace/ask-button.ts</b><br/>askButtonPlace"]:::comp
    md["<b>workspace/chat-markdown.ts</b><br/>parseChatMarkdown"]:::comp
    messageStyle["<b>workspace/message-style.ts</b><br/>Message classes by author"]:::comp
    dates["<b>workspace/conversation-dates.ts</b><br/>dateMessages"]:::comp
    intro["<b>sign-in/intro.ts</b><br/>claimIntro, introStart"]:::comp
    record["<b>activity/record.ts</b><br/>recordStudentActivity"]:::comp
    pictures["<b>my-courses/course-illustration.ts</b><br/>courseIllustration"]:::comp
    timeTextH["<b>staff/time-text.ts</b><br/>timeText"]:::comp
    localTime["<b>staff/local-time.ts</b><br/>zoneText, dateTimeText, stampText, zonedParts"]:::comp
    viewerZone["<b>composables/use-viewer-time-zone.ts</b><br/>useViewerTimeZone"]:::comp
    carried["<b>composables/use-carried-from.ts</b><br/>useCarriedFrom"]:::comp
    runText["<b>staff/co-learner-run-text.ts</b><br/>runStatusText, tokensText"]:::comp
    paging["<b>review/activity-pages.ts</b><br/>activityPage, pageOfEvent"]:::comp
    reviewNav["<b>review/review-navigation.ts</b><br/>reviewSections, sectionInView"]:::comp
    patternText["<b>review/pattern-text.ts</b><br/>hintUseText"]:::comp
    courseInsights["<b>lecturer/course-insights.ts</b><br/>Insights figures"]:::comp
    studentFilters["<b>lecturer/student-filters.ts</b><br/>Tab filters"]:::comp
    lecturerTabs["<b>lecturer/tabs.ts</b><br/>Lecturer page tabs"]:::comp
    lecturerPlace["<b>lecturer/place.ts</b><br/>Lecturer place codec"]:::comp
    courseEditorH["<b>lecturer/course-editor.ts</b><br/>Course editor steps and counts"]:::comp
    blockUndo["<b>lecturer/block-undo.ts</b><br/>Block removal and its Undo offer"]:::comp
    changeMarksH["<b>lecturer/change-marks.ts</b><br/>Change marks against the published course"]:::comp
    courseChecks["<b>lecturer/course-checks.ts</b><br/>Fixed checks and the publishing rule"]:::comp
    courseIssues["<b>lecturer/course-issues.ts</b><br/>useCourseIssues"]:::comp
    courseChat["<b>lecturer/course-chat.ts</b><br/>useCourseChat"]:::comp
    suggestedEdits["<b>lecturer/suggested-edits.ts</b><br/>Apply and undo a Suggested edit"]:::comp
    assistantPanelH["<b>lecturer/assistant-panel.ts</b><br/>useAssistantPanel"]:::comp
    materialSearchH["<b>lecturer/material-search.ts</b><br/>Whether a file is searchable"]:::comp
    courseOverview["<b>lecturer/course-overview.ts</b><br/>Overview figures and pie shapes"]:::comp
    evalRuns["<b>composables/use-sys-eval-runs.ts</b><br/>Shared live runs and streaming"]:::comp
    evalState["<b>sys-eval/run-state.ts</b><br/>reduceRun, offersShieldBackOn"]:::comp
    evalHelpers["<b>sys-eval/ route, case-log,<br/>past-run, sections</b><br/>address, filter and wording"]:::comp
    wakeLockH["<b>security/wake-lock.ts</b><br/>createRunWakeLock"]:::comp
  end

  index -->|"createDraftStore"| drafts
  coursesPage -->|"courseIllustration"| pictures
  practice -->|"createDraftStore,<br/>draftAfterSwitch"| drafts
  canvas -->|"createArrangementStore, ..."| arr
  index -->|"resolveWorkspaceLayout, ..."| layout
  index -->|"phonePanelAfter, phoneMediaQuery"| phonePanel
  practice -->|"phoneMediaQuery"| phonePanel
  canvas -->|"phoneMediaQuery"| phonePanel
  index -->|"tabAfterKey"| panelTabs
  practice -->|"practiceViewAfter,<br/>resultMark, checkHeadline"| practiceView
  practice -->|"tabAfterKey"| panelTabs
  chatPanel -->|"messageBoxKeyAction, ..."| messageBox
  chatPanel -->|"offersFindHint, suggestedFile, ..."| find
  index -->|"askButtonPlace"| askButtonH
  mwlayout -->|"resolveWorkspaceLayout, ..."| layout
  chatmd -->|"parseChatMarkdown"| md
  chatPanel -->|"bubbleClass, ..."| messageStyle
  convPage -->|"bubbleClass, ..."| messageStyle
  reviewPage -->|"timeText"| timeTextH
  reviewParts -->|"timeText"| timeTextH
  reviewParts -->|"runStatusText, runSourceText,<br/>runFailed, tokensText"| runText
  runLogPage["<b>pages/admin/agents.vue</b>"]:::near
  sysEvalPage["<b>pages/admin/sys-eval.vue</b><br/>and its section components"]:::near
  runLogPage -->|"runStatusText, runSourceText,<br/>runFailed, tokensText"| runText
  sysEvalPage -->|"useSysEvalRuns (auto-import)"| evalRuns
  sysEvalPage -->|"useSysEvalRoute, useCaseLog,<br/>labels"| evalHelpers
  evalRuns -->|"initialRunState, reduceRun,<br/>runRequest"| evalState
  sysEvalPage -->|"createRunWakeLock"| wakeLockH
  activityTableC -->|"timeText"| timeTextH
  activityTableC -->|"activityPage, pageOfEvent"| paging
  reviewPage -->|"reviewSections, sectionInView"| reviewNav
  reviewPage -->|"hintUseText"| patternText
  overviewParts -->|"classSummary, progressGroups,<br/>progressGroupOf, ringSegment"| courseOverview
  filterParts -->|"lecturerTabs"| lecturerTabs
  filterParts -->|"readLecturerPlace,<br/>lecturerPlaceQuery, lecturerHome"| lecturerPlace
  lecturerPlace -->|"lecturerTabOf"| lecturerTabs
  insights -->|"carriedFrom"| lecturerPlace
  reviewPage -->|"lecturerBack"| lecturerPlace
  reviewPage -->|"useCarriedFrom (auto-import)"| carried
  reviewParts -->|"useCarriedFrom (auto-import)"| carried
  convPage -->|"useCarriedFrom (auto-import)"| carried
  carried -->|"carriedFrom"| lecturerPlace
  lecturerPlace -->|"noStopChosen, type ChosenStop"| courseInsights
  lecturerPlace -->|"readStudentFilters,<br/>studentFiltersQuery"| studentFilters
  editorParts["<b>components/lecturer/</b><br/>CourseEditor"]:::near
  editorParts -->|"editorSteps, moveItem, newBlock,<br/>renamePart, stepGaps, totalGaps,<br/>stepOfItem, panelOutOfView"| courseEditorH
  editorParts -->|"changeMarks, rowMarks, nameClass"| changeMarksH
  editorParts -->|"publishVerdict"| courseChecks
  editorParts -->|"useCourseIssues"| courseIssues
  editorParts -->|"useAssistantPanel"| assistantPanelH
  editorParts -->|"useCourseChat, editFields,<br/>editTitle"| courseChat
  courseChat -->|"editState, applyEdit,<br/>canUndo, undoEdit"| suggestedEdits
  courseChat -->|"outlineOf"| courseIssues
  suggestedEdits -->|"same"| changeMarksH
  courseIssues -->|"same"| changeMarksH
  courseIssues -->|"createCourseChecker"| courseChecks
  courseChecks -->|"emptyItems"| courseEditorH
  editorParts -->|"removeBlock, restoreBlock,<br/>useUndoOffer"| blockUndo
  editorParts -->|"materialSearch"| materialSearchH
  courseInsights -->|"moduleStateOf"| courseOverview
  insights -->|"coursePath, pathStops, busiestStop,<br/>studentPage, pageNumbers,<br/>furthestBehind, studentCountText,<br/>moduleMistakes"| courseInsights
  insights -->|"classSummary"| courseOverview
  filterParts -->|"filterStudents, noFilters,<br/>progressPieStudents"| studentFilters
  studentFilters -->|"moduleStateOf,<br/>progressGroupOf"| courseOverview
  courseInsights -->|"currentModule"| studentFilters
  timeTextH -->|"dateTimeText"| localTime
  dates -->|"zonedParts, twoDigits"| localTime
  chatPanel -->|"dateMessages"| dates
  convPage -->|"dateMessages"| dates
  timePages["<b>pages/lecturer.vue,</b><br/>review/conversation.vue,<br/>review/knowledge-tracing.vue"]:::near
  timePages -->|"useViewerTimeZone (auto-import)"| viewerZone
  timePages -->|"zoneText, dateTimeText, stampText"| localTime
  signin -->|"claimIntro, introStart, ..."| intro
  index -->|"recordStudentActivity"| record
  signin -->|"recordStudentActivity"| record
  signup -->|"recordStudentActivity"| record
  arr -.->|"type: RoadmapModule"| turnTypes
  courseInsights -.->|"type: ModuleState"| turnTypes
  drafts -->|"key co-learner-draft:..."| ls
  arr -->|"key co-learner-roadmap-arrangement:..."| ls
  intro -->|"key colearner-sign-in-intro"| ls
  layout -->|"cookie options"| cookie

  style helpers fill:none,stroke:#8b949e,stroke-dasharray:5 4
```

## Files

| File | Responsibility | Where state lives |
|---|---|---|
| `my-courses/course-illustration.ts` | `courseIllustration(courseId)`: the picture in `public/course-illustrations/` for a course, or null, when the My courses card draws its neutral default. Credits are in `web/course-specs/LICENSE.md`. | Nothing |
| `drafts/store.ts` | Per-student, per-exercise draft code; `draftAfterSwitch` saves the draft being left and returns the one entered (or the starter code). | The storage object passed in; `PracticePanel` passes `localStorage`. |
| `drafts/editor-snapshot.ts` | The Editor snapshot decision (ADR 0022): `snapshotDue` sends only when observation is on, five seconds have passed since the last edit, the thirty second per-exercise limit has passed, and the code hash differs from the starter code and the last one sent. A refusal caused only by the limit returns `retryInMs`. `codeHash` is the FNV-1a hash of the draft, eight lowercase hex characters. | None; `PracticePanel.vue` keeps the timer and the sent times and hashes in memory. |
| `mindmap/arrangement.ts` | Where each module card sits on the canvas, zoom and pan maths, connectors, collision avoidance, and `readLegacyArrangement`. | Reads the legacy keys by student and size class from `localStorage` for one-time import. The account arrangement lives on the server. |
| `workspace/layout.ts` | The two layouts (`study`, `mindmap`), the cookie name and options, and `resolveWorkspaceLayout` (query first, then cookie, then `study`). Old values `map` and `roadmap` open Mindmap. `ide` opens Study. | Cookie `workspace-layout`, set by `pages/index.vue`. |
| `turn/turn-client.ts` | The workspace's conversation with `POST /turn`. `createTurnClient(view, hooks, fetch)` sends every event, reads the NDJSON stream, shows states in order, holds the select and send locks, queues module choices so the last one is saved, rolls a failed choice back to the last confirmed state, repeats the id of a request whose answer never came, queues failed Runs for review, and asks for today's plan (`daily_plan`) once in the background when a shown state has none, taking only the plan from the answer and leaving a failure to the student's retry. `view` is a plain object the page makes reactive; `hooks` supply the activity reports, the toast and the browser's paint. |
| `workspace/phone-panel.ts` | The phone panel rules: `phonePanelAfter` takes whether the screen is a phone (below 48rem), the Study panel showing (`working` or `conversation`), whether the "Teacher replied" notice is raised, and an event (`quote-asked`, `teacher-replied`, `submission-sent`, `quiz-answered`, `conversation-opened`), and returns the panel to show and the notice state. It also exports `phoneMediaQuery`, the one phone breakpoint the page, `PracticePanel.vue` and `MindmapCanvas.vue` match. A Quote shows the Conversation; a Teacher reply raises the notice unless the Conversation shows; a Submission or a Quiz answer keeps the panel; opening the Conversation clears the notice. Off a phone nothing switches and nothing is raised. Mindmap panels are not its concern. | None; `pages/index.vue` holds the panel and the notice. |
| `workspace/message-box.ts` | The Conversation's message box: `messageBoxKeyAction` decides whether Enter sends (fine pointer) or adds a line (coarse pointer, Shift, or composing), and the box grows to five lines (`messageBoxHeight`, `messageBoxEnterKeyHint`). | None; `ConversationPanel.vue` reads the pointer. |
| `workspace/find.ts` | Find in the app: `offersFindHint` and `findHintChosenBy` for the `/find` hint, `isEmptyFind` for a `/find` with no question, `splitFind`, which separates the command of a Find from the rest by the server's rule (or, while typing, as soon as the command is whole), and `suggestedFile`, the listed Extra Materials file a reading suggestion card can open. Uses `messageBoxKeyAction`; types from `shared/turn`. | None. |
| `workspace/interview.ts` | The student's Interview in the app: reading its state, starting, answering and ending, and reading again when a reply was overtaken. |
| `lecturer/interviews.ts`, `review/interviews.ts` | The lecturer's Interview locks, counted down on the server's clock, and the Staff review's reading of Interviews. |
| `workspace/ask-button.ts` | `askButtonPlace` puts the computer's Ask button just below a selection (above it when there is no room), clamped inside the viewport by the button's measured size. | None; `pages/index.vue` measures the button. |
| `workspace/panel-tabs.ts` | `tabAfterKey` takes a key, the selected panel tab's index and the tab count, and returns the tab to move to: Left and Right wrap, Home and End go to the ends, other keys return `null`. | None; `pages/index.vue` and `PracticePanel.vue` focus and open the tab. |
| `workspace/practice-view.ts` | The phone Practice views. On a phone Practice shows one of `problem`, `code` or `result` at a time, as coding sites do; a wider screen shows all three stacked. `practiceViewAfter` takes the view showing and an event (`run-started`, `submit-started`, `exercise-switched`): Run and Submit open `result`, a new exercise opens `problem`. `resultMark` gives the Result tab's dot (`none`, `passed`, `failed`) from the last Run or practice check, and `checkHeadline` the check's headline, e.g. "2 of 3 tests passed". | None; `PracticePanel.vue` holds the view. |
| `workspace/chat-markdown.ts` | Parses the Markdown subset into a node tree (paragraphs, inline code, bold, italic, lists, fenced code); never produces HTML; tolerant of half-streamed text. A heading in a reply stays bold text. Materials pass `{ headings: true }`, and that tree has a heading node. | None. |
| `workspace/message-style.ts` | The classes and portraits of a message by author, shared by `ConversationPanel`, `StudentText` and the staff conversation page. | None. |
| `workspace/conversation-dates.ts` | The day separator and time of each message, in a given time zone (the browser's by default). | None. |
| `staff/time-text.ts` | `timeText`: a record's time as the staff review writes it, `dateTimeText` in UTC, or "Before times were kept". | None. |
| `staff/local-time.ts` | A moment in a given time zone, with `Intl.DateTimeFormat`: `zoneText` names the zone and its offset on the day ("Indochina Time (GMT+7)", or "UTC"), `dateTimeText` writes "Nov 17, 2026, 6:30 AM" and `stampText` "2026-11-17 06:30". `zonedParts` splits a moment into its day and 24-hour clock in a zone, the one place that is done: `stampText` and `workspace/conversation-dates.ts` build on it, as `staff/time-text.ts` builds on `dateTimeText`. Shows local time in Course history on `pages/lecturer.vue`, `pages/review/conversation.vue` and `pages/review/knowledge-tracing.vue`. | None. |
| `composables/use-carried-from.ts` | `useCarriedFrom`: a computed `carriedFrom(route.query.from)` that follows the route, so the Staff review pages and their parts keep the lecturer's place on their links to each other without importing the lecturer place codec. Auto-imported by `pages/review/[studentNumber].vue`, `pages/review/conversation.vue`, `pages/review/knowledge-tracing.vue`, `CourseProgressSection.vue`, `ConversationList.vue` and `CoLearnerRunsTable.vue`. | None. |
| `composables/use-viewer-time-zone.ts` | `useViewerTimeZone`: a ref that is `'UTC'` on the server and the browser's first render, so hydration sees the same text, and becomes the browser's own zone once the page mounts. Auto-imported by the three pages above. | None. |
| `staff/co-learner-run-text.ts` | A Co-learner run in words for staff: `runStatusText` (a timeout or a block reads "the Teacher answered without it", a block with no verdict is "Blocked as unusable"; a trim is named), `runFailed`, `runSourceText` and `tokensText` (an unreported count is a dash, never zero). Used by `CoLearnerRunsTable.vue` and `pages/admin/agents.vue`. | None. |
| `staff/teacher-run-text.ts` | A Teacher run in words for the Agents page: `teacherRunStatusText` (replied, downgraded, blocked, quiet, step cap, failed), `teacherRunFailed` (failed or step cap) and `teacherPhaseText` (Turn or Plan). Used by `pages/admin/agents.vue`. | None. |
| `review/activity-pages.ts` | Pure paging of the staff review's Latest activity, 20 rows a page, finding an event by its place in the list. | None. |
| `review/review-navigation.ts` | The staff review's sections in page order (Course progress only with mastery) for the pinned section links, and which one is in view from the headings' positions; at the end of the page the heading on screen decides, preferring the one the lecturer jumped to. | None. |
| `review/pattern-text.ts` | `hintUseText(levels)`: a module's hint use on the staff review's Learning pattern in plain words, by the most direct of the three hint levels reached ("hints up to level 2 of 3"). | None. |
| `lecturer/course-overview.ts` | Pure derivation for the lecturer Students and Insights tabs: class totals, the Course progress groups (each a name, a range and its pie colour), a student's state for one module, module states totalled by state, and the SVG path of a pie slice or ring segment. Imported by `ClassOverview.vue`, `StudentFilters.vue`, `ProgressGroupsPie.vue`, `PieChart.vue`, `ModuleRing.vue`, `CourseInsightsPanel.vue`, `lecturer/course-insights.ts` and `tests/app/course-overview.test.ts`. |
| `lecturer/student-filters.ts` | The filters the Students and Insights tabs share: search, campus, Course progress group and current module (the first module open to a student, or none), applied together on the page, and the students the progress pie counts (every filter but Course progress). `readStudentFilters` and `studentFiltersQuery` convert the filters to and from the URL query (`search`, `campus`, `group`, `module`); an unknown or repeated value turns that one filter off. Imported by `lecturer/place.ts`, `StudentFilters.vue`, `StudentRoster.vue`, `CourseInsightsPanel.vue`, `pages/lecturer.vue`, `lecturer/course-insights.ts` and `tests/app/student-filters.test.ts`. | None. |
| `lecturer/tabs.ts` | The lecturer page's four tabs in header order (Students, Insights, Course editor, Settings) and `lecturerTabOf`, which reads the `?tab=` query, opens the Course editor for the retired `preview`, and falls back to Students. Imported by `pages/lecturer.vue`, `LecturerHeader.vue`, `lecturer/place.ts` and `tests/app/lecturer-tabs.test.ts`. | None. |
| `lecturer/roster-sort.ts` | The order of the lecturer's student list: `sortRoster` (a sorted copy; student numbers sort as numbers, progress ties by name), `toggledSort` for a table's column header, and `rosterSortOptions` with `rosterSortOf` / `rosterSortValue` for the phone's Sort select, each order named for what comes first. Imported by `StudentRoster.vue` and `tests/app/roster-sort.test.ts`. |
| `lecturer/place.ts` | The **lecturer place codec**: `readLecturerPlace(query, moduleIds)` and `lecturerPlaceQuery(place)` convert between the URL query and the lecturer's place, the tab, the student filters (Students and Insights only) the stop chosen in "Where each student is now" on Insights (`stop`, a `ChosenStop` from `lecturer/course-insights.ts`), and the `page`: of that stop's students on Insights, of the student list on Students. Reading tolerates anything: an unknown tab opens Students, and an unknown Campus, group or module, a malformed page or a repeated value turns only that part off. Writing leaves defaults out, so an unfiltered Students tab is a bare `/lecturer`. A link to a Staff review carries the place as one `from` value (`reviewFrom`, the place's query as search text). `lecturerBack(from)` turns it into the review's Back link: always `/lecturer` with only known keys and values (a module id is checked only for its shape, since the review knows no course), labelled "Back to students" or "Back to insights"; a missing, repeated or malformed `from`, or a tab with no student list, falls back to a bare `/lecturer`. `carriedFrom(from)` is the cleaned `from` query the Staff review pages keep on their links to each other (they read it through `useCarriedFrom`). Imported by `pages/lecturer.vue`, `LecturerHeader.vue`, `StudentRoster.vue`, `CourseInsightsPanel.vue`, `CoursePath.vue`, `pages/review/[studentNumber].vue` (`lecturerBack`), `composables/use-carried-from.ts`, `tests/app/lecturer-place.test.ts` and `tests/app/lecturer-review-back.test.ts`. | None. |
| `lecturer/course-editor.ts` | The pure parts of the Course editor: its five steps, moving an item up or down a list, renaming a part along with the modules filed under it, the starter values of a new materials block (saving a draft refuses an empty block field), and the fields a module still leaves empty (`emptyItems`, counted by step in `stepGaps`), a block still holding its starter text included. The counts guide the lecturer and the fixed checks read the same list. `stepOfItem` names the step that shows an item. `panelOutOfView` decides whether choosing a module or step scrolls the edit panel: its top is hidden under the pinned header and save bar, or too far down for its heading to show. Imported by `CourseEditor.vue`, `course-checks.ts` and `tests/app/course-editor.test.ts`. | None. |
| `lecturer/change-marks.ts` | `changeMarks(draft, published)`: A for a module the published course lacks, M for one whose content or order differs, and M for the course details when they differ or a module was removed (Spec 15). `rowMarks` and `nameClass` give each row its letters, their words and the colour of the strongest, E over A and M. Imported by `CourseEditor.vue`, `CourseOutline.vue`, `ChangeMarks.vue` and `tests/app/change-marks.test.ts`. | None. |
| `lecturer/course-checks.ts` | The fixed checks that make a verified **Course issue** (ADR 0030): an empty field or starter text, two identical quiz choices, a reference solution that fails its tests, starter code that already passes all three. `createCourseChecker` runs one exercise at a time on a Python runner, stops a run ten seconds after Python starts on it and counts it as failed, and reports exercises as unchecked, not faulty, when Python cannot start or takes more than sixty seconds to. `checkSolution` is the same run for a Suggested edit's exercise. `publishVerdict` stops a publish on any issue. Imported by `course-issues.ts`, `CourseEditor.vue` and `tests/app/course-checks*.test.ts`. | `app/python/runner.ts` (the runner it is given). |
| `lecturer/course-issues.ts` | `useCourseIssues`: the verified issues of the modules checked so far, `scan` with progress and `cancel`, a recheck of a checked module once typing pauses on a change to it, and `reset` when the draft is discarded or imported over. A scan asked to `suggest` also asks the Assistant about each module; Publish does not. Suggestions follow their item (a block as it moves), read Changed since scan after an edit, go with a removed item, and can be dismissed. Nothing is stored. Imported by `CourseEditor.vue`, `course-chat.ts`, `CourseIssuesList.vue` and `tests/app/course-issues.test.ts`. | The `suggest` call it is given. |
| `lecturer/course-chat.ts` | `useCourseChat`: the chat with the Assistant, which outlives the panel. Sends the open module as it is on screen, the outline and the newest messages, keeps what was typed when a call fails, and holds each Suggested edit's card. An edit read from a draft since replaced, or for a removed module, does not apply. Imported by `CourseEditor.vue`, `CourseChat.vue`, `SuggestedEditCard.vue` and `tests/app/course-chat.test.ts`. | The `send` call it is given. |
| `lecturer/suggested-edits.ts` | `editState`, `applyEdit`, `undoEdit` and `canUndo`: an edit applies only while its item holds what the Assistant read, compared by content, a moved block found by it; Undo lasts until the item changes again. `editFields` and `editTitle` are what a card shows. Imported by `course-chat.ts`, `SuggestedEditCard.vue` and `tests/app/suggested-edits.test.ts`. | None. |
| `lecturer/assistant-panel.ts` | `useAssistantPanel`: which tab the Assistant shows, and whether its sheet is open on a narrower screen. Its dock's width and folding are in `composables/use-assistant-dock.ts`. Imported by `CourseEditor.vue`, `AssistantPanel.vue` and `AssistantFrame.vue`. | None. |
| `lecturer/syllabus.ts` | `descriptionText` and `descriptionFrom`: the course description as the text of the Course editor's Syllabus fields (one item a line) and back; all fields empty means no description. Imported by `SyllabusEditor.vue` and `tests/app/syllabus-editor.test.ts`. | None. |
| `lecturer/block-undo.ts` | Removing a Course editor materials block and undoing it. `removeBlock` takes the block out and returns what Undo needs (module, position, block); `restoreBlock` puts it back at the same position. `useUndoOffer` holds one Undo offer, which ends after ten seconds (`undoWindowMs`) or at the next edit, read as any change to the draft after the offer opened. Imported by `CourseEditor.vue` and `tests/app/block-undo.test.ts`. | None. |
| `lecturer/material-search.ts` | `materialSearch(statuses, url)`: what the Course editor says about whether the Teacher can search an Extra Materials file, and whether it offers Retry. Says nothing until the server has answered; a file not in the published list reads as searchable after publish. Imported by `CourseEditor.vue` and `tests/app/material-search.test.ts`. | None. |
| `lecturer/course-insights.ts` | Pure derivation of the Insights figures from the lecturer response: the course path (who is working on each module, who has none open), the stops a student can stand at and the busiest, the stop the lecturer chose (`ChosenStop`, or `noStopChosen` for the busiest), a page of 10 students and the page numbers to offer, the students furthest behind, the student count in words, and one module's common mistakes (`moduleMistakes`: its Mistake record counts by error kind, most common first, kinds with none left out, on the module with the most records until one is chosen). | None. |
| `sign-in/intro.ts` | Decides whether the sign-in intro plays (once per device, never with reduced motion) and computes the starting transform; exports an inline head script. | `localStorage` key `colearner-sign-in-intro`. |
| `activity/record.ts` | Posts one client report to `POST /api/student`: `signed_in`, `module_opened`, `mode_switched`, `layout_switched`, `code_run`, `run_finished`, `pasted`, `went_idle`, or `returned`. A failure does not undo the action. A finished run reports the exercise id, and separately its outcome and error name. A paste reports the character count. The workspace reports going quiet and coming back. | None. The server keeps the activity log, and no page lists it. |
| `sys-eval/run-state.ts` | One section's live run as one immutable state, folded by `reduceRun` from the `start`, `case`, `done` and `saved` events plus the `tick`, `cancel` and `finish` actions. An event after done or cancel is ignored, except `saved`, which names the record a rerun links to. `offersShieldBackOn` says whether to offer turning the VerifyShield back on; `runRequest` and `startErrorMessage` hold each section's route and refusals. | None. |
| `sys-eval/route.ts`, `composables/use-sys-eval-route.ts` | The SysEval address read and written: section, view, record and filter, with their fallbacks, and the query an old `/admin/security` link is sent on with. | None. |
| `sys-eval/case-log.ts` | Turns a Security or other case event into one `LogCase`, counts and filters by All, Passed and Failed (an error is under Failed), and pages the log through `admin/pager`. | None. |
| `sys-eval/past-run.ts`, `sys-eval/sections.ts` | What the lists and summaries say about a saved run in every section, and each section's name, icon and rule. | None. |
| `security/wake-lock.ts` | `createRunWakeLock` keeps a phone's screen awake while a SysEval run streams, so a resting phone does not drop the stream and cancel the run. The page calls `sync` with whether a run streams and whether the page is visible; it takes the screen wake lock, takes it again after the browser dropped it on a hidden page, and lets it go when the run ends or the page unmounts (`release`). Without wake lock support, or when the browser refuses it, the run goes on as before. Imported by `pages/admin/sys-eval.vue` and `tests/app/security-run-wake-lock.test.ts`. | The wake lock sentinel, in the closure. |
| `composables/use-sys-eval-runs.ts` | The app-level live runs, one state per section and one run at a time: the client-only fetch and NDJSON reading, the AbortController and the 500 ms ticker. Starting while a run is active is a no-op. Leaving the page never aborts a run; a reload clears it. | Nuxt shared state `admin-sys-eval-runs`; the controller and ticker live in module scope. |

## Verified imports

- Imports from this repo: type-only, `mindmap/arrangement.ts` (`RoadmapModule` from `shared/turn`), `sys-eval/run-state.ts` (events from `shared/injection-suite` and `shared/sys-eval`) and `lecturer/course-insights.ts` (`errorKinds` from `shared/error-kind` at runtime; `shared/campus`, `shared/lecturer`, `moduleStateOf` from `lecturer/course-overview.ts` and `currentModule` from `lecturer/student-filters.ts`, which also uses `progressGroupOf`, which imports `shared/lecturer` and `shared/turn`). `composables/use-sys-eval-runs.ts` imports the reducer from `sys-eval/run-state` and `sysEvalSectionIds` from `shared/sys-eval`; `sys-eval/case-log.ts` imports `admin/pager` and `injectionCategoryLabels`; `sys-eval/past-run.ts` imports `admin/time`. The other files import nothing from this repo. `activity/record.ts` calls `$fetch`, which Nuxt provides.
- `turn/turn-client` imports only types, from `shared/turn` and `drafts/editor-snapshot`; it is imported by `pages/index.vue` and tested with a fake fetch in `turn-client.test.ts`.
- Importers: `my-courses/course-illustration` by `pages/courses.vue` and `tests/app/my-courses.test.ts`; `drafts/store` by `pages/index.vue`, `PracticePanel.vue`, `draft-store.test.ts`; `drafts/editor-snapshot` by `PracticePanel.vue` (runtime), `pages/index.vue` (type) and `editor-snapshot.test.ts`; `mindmap/arrangement` by `MindmapCanvas.vue`, `mindmap-arrangement.test.ts`; `workspace/layout` by `pages/index.vue`, `middleware/workspace-layout.ts`; `workspace/phone-panel` by `pages/index.vue`, `PracticePanel.vue`, `MindmapCanvas.vue`, `phone-panel.test.ts`; `workspace/message-box` by `ConversationPanel.vue`, `workspace/find`, `message-box.test.ts`; `workspace/find` by `ConversationPanel.vue`, `StudentText.vue`, `find.test.ts`; `workspace/ask-button` by `pages/index.vue`, `ask-button.test.ts`; `workspace/panel-tabs` by `pages/index.vue`, `PracticePanel.vue`, `panel-tabs.test.ts`; `workspace/practice-view` by `PracticePanel.vue`, `practice-view.test.ts`; `workspace/message-style` and `workspace/conversation-dates` by `ConversationPanel.vue` and `pages/review/conversation.vue` (`message-style` also by `StudentText.vue`); `workspace/chat-markdown` by `ChatMarkdown.vue` and `ChatInline.vue` (type), `chat-markdown.test.ts`; `sign-in/intro` by `pages/sign-in.vue`, `sign-in-intro.test.ts`; `activity/record` by `pages/index.vue`, `pages/sign-in.vue` and `pages/sign-up.vue`; `staff/time-text` by `pages/review/[studentNumber].vue`, `ConversationList.vue`, `DailyPlanCard.vue`, `LearningPlanCard.vue`, `LatestActivityTable.vue`, `CoLearnerRunsTable.vue` and `local-time.test.ts`; `staff/local-time` by `pages/lecturer.vue`, `pages/review/conversation.vue`, `pages/review/knowledge-tracing.vue`, `staff/time-text`, `workspace/conversation-dates` and `local-time.test.ts`; `staff/co-learner-run-text` by `CoLearnerRunsTable.vue`, `pages/admin/agents.vue`, `co-learner-run-text.test.ts`; `review/activity-pages` by `LatestActivityTable.vue`, `activity-pages.test.ts`; `review/pattern-text` by `pages/review/[studentNumber].vue`, `review-names.test.ts`; `review/review-navigation` by `pages/review/[studentNumber].vue`, `review-navigation.test.ts`; `lecturer/course-insights` by `CourseInsightsPanel.vue`, `CoursePath.vue`, `PagePicker.vue`, `StudentRoster.vue`, `pages/lecturer.vue`, `course-insights.test.ts`; the `sys-eval/` files by `pages/admin/sys-eval.vue`'s components, the two SysEval composables and `sys-eval-{route,case-log,past-run,run-state}.test.ts`; `security/wake-lock` by `pages/admin/sys-eval.vue` and `security-run-wake-lock.test.ts`. The composables are auto-imported by Nuxt.
- Each file here has a unit test under `web/tests/` except `workspace/message-style.ts`, `staff/time-text.ts`, `activity/record.ts`, `sys-eval/sections.ts`, the two SysEval composables, `composables/use-viewer-time-zone.ts` and `composables/use-carried-from.ts`. What the server stores for a report is covered by `student-handler.test.ts`.

## Notes

- The draft stays on the student's device. The mindmap arrangement is saved per student and course. The layout is a per-device cookie.
