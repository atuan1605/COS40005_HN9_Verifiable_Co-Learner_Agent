# Component: workspace components

> [C4 index](../../README.md) / Level 3: Components / Web app

The panels of the workspace: conversation, course roadmap list, mindmap canvas, materials, the module quiz, practice and editor.
`web/app/components/workspace/`. Part of [web-app/00-overview.md](00-overview.md).

Legend: solid = runtime import (dashed lines are not used here because every `shared/turn` import is a type and
is listed below). Blue = this component, grey = other components, brown = external.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  classDef ext fill:#8a5a00,stroke:#5c3c00,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  index["<b>pages/index.vue</b>"]:::near

  subgraph ws["workspace components"]
    direction LR
    conv["<b>ConversationPanel</b><br/>Chat, shield toggle"]:::comp
    cm["<b>ChatMarkdown</b>"]:::comp
    ci["<b>ChatInline</b>"]:::comp
    cr["<b>CourseRoadmap</b><br/>Roadmap list"]:::comp
    pg["<b>ProgressPanel</b><br/>Passed exercises"]:::comp
    wsb["<b>WeakSpotsBoard</b><br/>Weak spots layout"]:::comp
    rc["<b>MindmapCanvas</b><br/>Mindmap canvas"]:::comp
    mn["<b>MindmapNotes</b><br/>Note editor and links"]:::comp
    wa["<b>WorkingArea</b><br/>Learn and Practice tabs"]:::comp
    lp["<b>DailyPlanPanel</b><br/>Today's plan and its steps"]:::comp
    mb["<b>MaterialBlocks</b><br/>Materials in order"]:::comp
    mv["<b>MaterialVideo</b><br/>Embed or link"]:::comp
    qz["<b>QuizPanel</b><br/>Three questions, result<br/>once answered"]:::comp
    pp["<b>PracticePanel</b><br/>Run, Submit, results"]:::comp
    pe["<b>PythonEditor</b>"]:::comp
    px["<b>PythonExample</b>"]:::comp
    it["<b>InlineText</b>"]:::comp
  end

  chatmd["<b>workspace/chat-markdown.ts</b>"]:::near
  mats["<b>shared/materials.ts</b>"]:::near
  arr["<b>mindmap/arrangement.ts</b>"]:::near
  drafts["<b>drafts/store.ts</b>"]:::near
  runner["<b>python/runner.ts</b>,<br/>python/browser-runner.ts"]:::near
  hl["<b>python/highlight.ts</b>"]:::near
  cmpkg["<b>CodeMirror</b><br/>packages"]:::ext

  index --> conv
  index --> cr
  cr --> pg
  index --> rc
  index --> mn
  index --> wa
  conv --> cm
  cm --> ci
  cm -->|"parseChatMarkdown"| chatmd
  rc -->|"createArrangementStore,<br/>layout maths"| arr
  wa --> mb
  wa --> lp
  wa --> pp
  wa --> qz
  mb --> cm
  mb --> px
  mb --> mv
  mv -->|"videoEmbed"| mats
  qz --> it
  pp --> pe
  pp --> it
  pp -->|"createDraftStore,<br/>draftAfterSwitch"| drafts
  pp -->|"RunStopped; dynamic import<br/>of createPythonRunner"| runner
  pe -->|"dynamic import"| hl
  px -->|"dynamic import"| hl
  pe -->|"dynamic import"| cmpkg
  px -->|"dynamic import"| cmpkg

  style ws fill:none,stroke:#8b949e,stroke-dasharray:5 4
```

## Files

| File | Responsibility |
|---|---|
| `ConversationPanel.vue` | Student and Teacher bubbles, one Teacher typing row, event rows, and the message box with quoting. The message box is a text area that grows to five lines, then scrolls; on a fine pointer Enter sends and Shift+Enter starts a new line, on a coarse pointer return starts a new line and only Send sends (`workspace/message-box.ts`). The bubble and portrait classes are shared with staff conversation review. Typing `/` at the start of an empty message shows one `/find` hint above the box, chosen by tap, click, Tab or (where Enter sends) Enter; a `/find` with no question stays in the box with a reminder. A reading suggestion card whose file is still listed is a button that opens it (`workspace/find.ts`); otherwise it is plain text. The `/find` of a Find is set apart: as a chip in the sent bubble (`StudentText.vue`), and in the message box by an `aria-hidden` layer behind the text area that tints the command, moving with the box's scroll. While the student has scrolled up to earlier messages, new text leaves them there and a round button returns to the newest message; sending a message returns there too. Emits send, openLearn, openReading, close and active. |
| `StudentText.vue` | The words of a student's message, with the `/find` of a Find as a chip (`splitFind` in `workspace/find.ts`); the text reads and copies unchanged. Used by `ConversationPanel` and the staff conversation page. |
| `ChatMarkdown.vue`, `ChatInline.vue` | Render the small Markdown subset of a reply from the tree that `chat-markdown.ts` produces (never raw HTML). A reply keeps a heading line as bold text. Materials pass `headings`, so a lesson title is a heading (`h2` to `h6`; the module name stays the page's only `h1`). |
| `CourseRoadmap.vue` | Roadmap as a list grouped by part, with mastery bars, the threshold mark and the reason a module is closed, then the `ProgressPanel`. Its heading is the course's name and its header shows Course progress ("x/total complete", bar, %) from `courseProgress` in `shared/course-progress`. A Syllabus button, named only "Syllabus", opens the list before Part 1; it emits `openSyllabus`, and the page shows `SyllabusPanel` in the middle column until a module is chosen. Parts come from `groupByPart` in `workspace/course-parts.ts`, which shows a part name that already starts with "Part n" as it is. Takes `progress` from the turn state and passes it on. Emits `openSyllabus`, `selectModule` and `prefetchModule`. |
| `SyllabusPanel.vue` | The course's syllabus in the middle column, in boxes: a navy title block with the course name, the Course description under it when the spec has one (the expected hours, then bullet lists of what you will learn, who it is for and the languages) and three facts (parts, modules, mastery threshold), then a Schedule of topics with one box per part (a tinted heading with its module count, then its numbered modules and their summaries). Built from the roadmap and the description, so it sends no turn and holds no progress. Props `course`, `description` (from `RedrawState.courseDescription`), `modules`, `masteryThreshold`. Emits nothing. |
| `ExtraMaterialsPanel.vue` | Extra reading in the middle column, opened by the Extra Materials button after Syllabus (and in the phone menu): a file picker, a Download link and the open PDF. The list is the published course spec's `extraMaterials`, which the lecturer edits (and uploads PDFs to) in the Course editor's course details; the two bundled PDFs are static files in `public/extra-materials/`, printed from `extra-materials/*.md` by `scripts/build-extra-materials.ts`; publishing the course indexes the listed PDFs for Teacher research ([passage search](../server/20-passage-search.md)). A reading suggestion card can open it at a file and page (`target`), which the panel scrolls to. It sends no turn. |
| `InterviewPanel.vue` | The student's Interview, listed under the Extra Materials: the locked page with a lock icon and its reason, the start with its recording notice, one question at a time, and the end. It never mentions the analysis. |
| `PdfViewer.vue` | Draws a PDF page by page on canvases with `pdfjs-dist`, with a text layer so its words can be quoted to the Teacher. Asked for a page (`openAt`), it emits `showPage` with that page once all pages are drawn and the viewer is visible. |
| `WeakSpotsBoard.vue` | The Weak spots layout: one card per `RedrawState.weakSpotCards` entry with the module name, the open-mistake count and each target in plain words, and an Open module button (emits `openModule`). Imports only the `WeakSpotCard` type. |
| `ProgressPanel.vue` | The student's progress under the roadmap: the exercises passed, each with its module and its attempt count, with a plain empty line when there are none. Mastery per module is the roadmap's bar above it. Shows only `progress` from the turn state, so no review signal and no activity event can reach it. Emits nothing. |
| `MindmapCanvas.vue` | Mindmap canvas with draggable module cards, connectors, and a view that pans and zooms, including pinch zoom on phones. A saved note is a smaller card with a line to its module, and a line also joins two notes the student linked. Its controls (`Reset arrangement`, zoom out, fit, zoom in) sit at the bottom centre in a labelled toolbar with 44 px hit areas. The canvas emits position changes to the workspace page, which saves them with the student account. |
| `MindmapNotes.vue` | The notes panel, built with Nuxt UI: the student's notes as a list, scoped to the module in `defaultModuleId` (the module last chosen on the map, else the one being studied) with `Show all notes` to lift the scope, and one slot that shows either the read view or the editor. Choosing a note opens it read-only (title, image, body rendered as Markdown, an `Edit` button); `New note` and `Edit` open the editor in the same place and size. The editor's title, text and link pickers are Nuxt UI `UFormField`, `UInput`, `UTextarea` and `USelect`. It holds the title and text, one optional image (`Add image`, `Replace image`, `Remove image`), a colour from the palette tokens in `shared/mindmap.ts`, the module the note hangs on, and the links to the student's other notes with their `Remove link`. A finished save (the `saved` prop) returns to the read view. Emits `select`, `save(draft)` (the draft carries a picked image file, `null` to remove it, or nothing), `remove`, `link(noteId, targetNoteId)` and `unlink(linkId)`. The page shrinks a picked image with `utils/shrink-image.ts`; a new note sends it with `note_created`, so the save is one request, and a saved note sends `note_image_changed`; and its X button folds the whole mindmap panel to an `Open the mindmap panel` button. On a phone the panel is a sheet over the map: choosing a module only switches to it, and the map's `Notes` button opens the sheet on that module's notes. From tablet width up the panel floats over the map, sized to its content: it starts folded, opens when a module or note is chosen, and is not an obstacle, so opening it never moves a card. Instead `MindmapCanvas` (its `panelOpen` prop) slides the view left until the chosen module or note clears the panel, and slides it back on close unless the student has moved the view since. |
| `WorkingArea.vue` | Learn mode (today's plan, then the module's materials, then the quiz) and Practice mode (the practice panel). Materials are an ordered list of blocks. In the floating canvas layout it shows Learn only. The learn column cannot scroll sideways. Passes the quiz's `answer` event up as `quizAnswer`, which the page binds as `@quiz-answer`, the plan panel's `open` and `retry` as `openStep` and `retryPlan`, and the practice panel's `active` and `running` up unchanged. A step that names a quiz question reaches `QuizPanel` as `targetId`, which opens the quiz and scrolls to it, and `scrollToTop` is exposed for a materials step. Passes the page's `editorObservation` setting to the practice panel and its `snapshot` event up unchanged. |
| `DailyPlanPanel.vue` | "Today's plan" above the materials, the same in every module (`RedrawState.dailyPlan`): up to three steps with module, title, done state and reason, and how many are done. Each step is one button (`open`); the page opens the module's materials, the quiz question, the exercise in Practice, or for a review of mistakes the Weak spots layout. While the plan is `missing` it shows that the plan is being made, or with `failed` a Try again button (`retry`). It also words the `practise` and `complete` states and renders nothing when the plan is `unavailable`. |
| `StudySuggestionToast.vue` | The non-blocking toast with the one study suggestion: the server's sentence, a button with the server's label, an X and Escape. It closes itself after 10 seconds, pauses while hovered, touched or focused, stops after a failed dismissal, uses a polite live region and never takes focus. Props `suggestion`, `busy`, `error`; emits `close` and `follow`, and `pages/index.vue` dismisses first and then moves the student. On phones it sits in the page flow under the top bar and panel tabs, so it never covers them; on a computer it floats at the bottom right. Renders no Markdown. |
| `QuizPanel.vue` | The module's three questions under the materials, four choices each, collapsed until the student opens its header (the open state is not remembered). The header says how far the student is ("1 of 3 right · 1 to retry · 1 not tried", or the question count before any answer) from `quizProgress` and `quizProgressText` in `workspace/quiz-progress.ts`. Answering takes two steps on every screen size: a choice only selects (a radio group, the selection marked with a filled dot as well as colour, and changeable), and **Check answer** emits `answer` once, with the selection from `quizCheck` in the same file; the page sends it as a `quiz_answer` turn and the server marks it. The button is disabled and shows a spinner while the answer is sent. Choices are at least 44px tall on phones. Once a question is answered, its result comes back in the working area and the choices lock. After a wrong answer, Try again puts the question in a retrying mode, shown as a banner with Cancel, with the last wrong pick marked; the retry follows the same choose-then-check steps and is sent with `practice: true`. Every try counts toward mastery until the first right one, and the correct choice and the explanation show only once the student chooses it (ADR 0019). |
| `PracticePanel.vue` | Exercise chips, editor, Run and Submit. Runs code and tests in the Pyodide worker, keeps the draft in `localStorage` per student and exercise, emits `draft`, `snapshot`, `run`, `runFinished`, `pasted`, `active`, `running` and `submit`. While the `editorObservation` prop is on, the panel offers a `snapshot` (the module, the exercise and the draft's hash, never the code) five seconds after the last edit, at most once every thirty seconds per exercise and only for changed code, and offers it again when only the thirty second limit held it back (`drafts/editor-snapshot.ts`). `runFinished` is the exercise id, the outcome (`completed`, `error`, `stopped` or `failed`) and the error name when a run ends, including a failure, a stop, or the panel going away mid-run, and never the code. `pasted` is the character count of a paste, never the text. `active` is a Run, Stop or Submit click. `running` is true while a run or a check is in progress. On a phone a finished Run scrolls its output into view (`workspace/run-output.ts`), instantly under reduced motion. |
| `PythonEditor.vue` | CodeMirror 6 editor bound with `v-model`. Tab accepts the highlighted autocomplete suggestion; with none open Tab moves focus on, so keyboard users are not trapped. A paste emits the character count only. |
| `PythonExample.vue` | Read-only, highlighted code example. A long line scrolls inside the example, not the page. |
| `MaterialBlocks.vue` | Renders one module's materials in order: text (Markdown), a Python example, an image (URL and alt text, on a white card in both colour modes so a diagram drawn for paper stays readable on ink), or a video. A text block all in italics right after an image is its caption, centred under it. |
| `MaterialVideo.vue` | A YouTube or Vimeo address is an embedded player. Any other address is a link with the video's title. |
| `InlineText.vue` | Shows backtick spans as inline code. It has its own small parser; it does not use `chat-markdown.ts`. |

`ConversationPanel.vue` shows `Running tests…` for a Submission and `Co-learner agent is talking to Teacher agent…` during analysis before the Teacher's writing indicator. `WorkingArea.vue` shows the applicable progress beside Practice or the Quiz on phones. The state or stream error clears the progress messages.

## Verified imports

- As drawn. `MindmapNotes.vue` imports only the `NoteColour` type from `shared/mindmap`. `CourseRoadmap.vue` and `ConversationPanel.vue` import only types from `shared/turn` (and `ChatMarkdown`; `ConversationPanel.vue` also `StudentText`, which imports `workspace/find` and `workspace/message-style`); `CourseRoadmap.vue` also imports `ProgressPanel.vue`, which imports only the `ProgressView` type from `shared/turn`.
- Type-only imports of `shared/turn` (through the `#shared/turn` alias): `ConversationPanel`, `CourseRoadmap`, `MaterialBlocks` (`MaterialBlock`), `PracticePanel`, `QuizPanel` (`QuizQuestionView`, also through `workspace/quiz-progress`), `MindmapCanvas`, `WorkingArea`. `ChatInline` has a type-only import of `workspace/chat-markdown`.
- `MaterialVideo` imports `videoEmbed` from `shared/materials` at runtime.
- `PracticePanel` also has runtime imports of `python/runner` (`RunStopped`) and `drafts/editor-snapshot` (`snapshotDue`, `snapshotPauseMs`) and a dynamic import of `python/browser-runner`. `WorkingArea` imports the `EditorSnapshot` type from `drafts/editor-snapshot`.
- `PythonEditor` and `PythonExample` load `codemirror`, `@codemirror/lang-python`, `@codemirror/state` and `python/highlight` with dynamic `import()` inside `onMounted`.
- Imported by: `pages/index.vue` (the workspace panels). `CoursePreviewPanel.vue` (the Course editor's Preview of one module) imports `MaterialBlocks` and `PracticePanel`. `CourseEditor.vue` imports `SyllabusPanel` (its Preview of the Syllabus), `PdfViewer`, `SyllabusEditor.vue` (the Syllabus fields, one item a line) and `app/utils/shrink-image.ts` (`shrinkImage`: long side cut to 1024 px, re-encoded as WebP in the browser) and uploads an image block's file to `POST /api/lecturer/image`. `pages/review/conversation.vue` imports `ChatMarkdown` and `StudentText`. The other files are imported by siblings only.
- `DailyPlanPanel` imports `BusySpinner` and `InlineText` and, types only, `DailyPlanView` and `DailyPlanStepView` from `shared/turn`.
- `shared/materials.ts` is tested by `materials.test.ts` and `shrink-image.ts` by `diagram-alt-text.test.ts`. No test imports the Vue files.
