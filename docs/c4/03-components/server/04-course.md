# Component: course

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

`web/server/course/`, the course as data. A course is built from its **course spec** (ADR-0004): one value that
declares the parts, the modules in order, each module's content (materials, quiz, exercises, hint ladder,
and the lecturer's optional test and choice feedback) and the out-of-course keywords. From the spec the component builds a `Course`, which the
turn handler passes to the student model and the VerifyShield, and draws the roadmap a student sees. Everything
outside the folder goes through `index.ts`. Part of [server/00-overview.md](00-overview.md).

Legend: solid = runtime import, dashed = type-only import. Blue = this component, grey = other components.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  handleTurn["<b>turn/handle-turn.ts</b>"]:::near
  lecturer["<b>lecturer/handle-lecturer.ts</b>"]:::near
  outline["<b>routes/course-outline.get.ts</b>"]:::near
  studentModel["<b>student-model/index.ts</b>"]:::near
  shield["<b>verify-shield/index.ts</b>"]:::near
  staffReview["<b>staff-review</b>"]:::near
  admin["<b>admin/handle-admin.ts</b>"]:::near
  turnTypes["<b>shared/turn.ts</b>"]:::near

  subgraph course["course"]
    direction TB
    index["<b>index.ts</b><br/>the interface"]:::comp
    parser["<b>parse-course-spec.ts</b><br/>parseCourseSpec"]:::comp
    materialsFile["<b>materials.ts</b><br/>normaliseCourseSpec,<br/>legacy block conversion"]:::comp
    courseFile["<b>course.ts</b><br/>courseFromSpec, pythonCourse,<br/>roadmap, redirect text"]:::comp
    spec["<b>course-spec.ts</b><br/>CourseSpec and content types"]:::comp
    pythonSpec["<b>python-course.ts</b><br/>pythonCourseSpec (11 modules)"]:::comp
    studyModule["<b>study-module.ts</b><br/>StudyModule, canonicalModuleId"]:::comp
    modules["<b>modules/*.ts</b> (5 files)<br/>getting-started, variables, strings,<br/>conditionals, loops"]:::comp
  end

  handleTurn -->|"defaultCourseId, presentedRoadmap,<br/>redirectText, roadmapForStanding,<br/>studyModule, canonicalModuleId"| index
  handleTurn -.->|"types: Exercise, StudyModule"| index
  lecturer -->|"parseCourseSpec"| index
  outline -->|"defaultCourseId"| index
  staffReview -->|"defaultCourseId, moduleName"| index
  admin -->|"moduleName"| index
  index --> courseFile
  index --> parser
  index --> pythonSpec
  index --> studyModule
  parser -->|"normaliseCourseSpec"| materialsFile
  parser -->|"courseFromSpec"| courseFile
  parser -.->|"type: CourseSpec"| spec
  courseFile -->|"normaliseCourseSpec"| materialsFile
  courseFile -->|"canonicalModuleId"| studyModule
  courseFile -->|"pythonCourseSpec"| pythonSpec
  pythonSpec -->|"5 module contents"| modules
  pythonSpec -.->|"type: CourseSpec"| spec
  modules -->|"legacyMaterials"| materialsFile
  modules -.->|"type: ModuleContent"| spec
  materialsFile -.->|"type: MaterialBlock"| turnTypes
  materialsFile -.->|"types: CourseSpec, ModuleSpec"| spec
  courseFile -.->|"types: CourseSpec, StudyModule"| spec
  studyModule -.->|"type: ModuleContent"| spec
  courseFile -.->|"type: CourseStanding"| studentModel
  courseFile -.->|"type: CourseScope"| shield
  courseFile -.->|"type: RoadmapModule"| turnTypes
  spec -.->|"type: ExerciseCheck,<br/>ModuleMaterials"| turnTypes

  style course fill:none,stroke:#8b949e,stroke-dasharray:5 4
```

## Files

| File | Responsibility |
|---|---|
| `course-spec.ts` | The course spec shape: `CourseSpec` (`specVersion` 2, `courseId`, `title`, `masteryThreshold`, optional `failuresBeforeRevision` (a whole number 1 to 10; three when absent), `parts`, `modules` in order, `outOfCourseKeywords`), `ModuleSpec` (`id`, `name`, `part`, `summary`, `keywords`, optional `content`), `ModuleContent`, `Exercise`, `QuizQuestion`. A module's materials are an ordered list of blocks: `text`, `code`, `diagram`, `image`, `video`. Tuple types enforce the counts: a quiz of exactly three questions of four choices, three tests per exercise, at least three exercises, a hint ladder of three rungs. An exercise test may carry optional `feedback`; a quiz question may carry `choiceFeedback`, a map from a choice index (0 to 3) to the lecturer's text for that choice. There is no misconception library and no static code check ([ADR 0015](../../../adr/0015-a-mistake-is-a-mistake-and-the-misconception-library-is-retired.md)). `course-spec.test-d.ts` checks that a spec breaking one does not compile. |
| `python-course.ts` | `pythonCourseSpec`: Introduction to Programming with Python as one course spec. 11 modules in 5 parts; modules 1 to 5 carry content from `modules/*.ts`, 6 to 11 are listed without content. Mastery threshold 0.9. |
| `materials.ts` | `legacyMaterials` turns the old heading, body, example, key point and scope note into text and code blocks. `normaliseCourseSpec` accepts spec version 1 or 2, converts old materials, migrates a stored spec from before ADR 0015 (`retired-misconceptions.ts`), and leaves the spec at version 2. `assertMaterialBlocks` rejects a block that is missing a field or has an unknown type, and the message names the module and the block. |
| `retired-misconceptions.ts` | `refuseRetiredFields` refuses a spec that still has `misconceptionResponses`, `codeMisconception` or `quiz.misconceptions`, naming the module (and question) and what to write instead. `retireMisconceptions` migrates a stored spec in place: a wrong choice that named a misconception gets that misconception's response as its `choiceFeedback` unless the choice already has feedback, and the retired fields are dropped. |
| `parse-course-spec.ts` | `parseCourseSpec(json)` refuses the retired misconception fields, normalises the spec, checks it with zod (version 2, one of the five block types, the same counts as `course-spec.ts`), then `courseFromSpec`. A stored course in the old materials shape still parses. Feedback is optional and must be non-blank once trimmed; `choiceFeedback` may name only choices 0 to 3, so a key such as `4` is refused. |
| `modules/*.ts` | The content of one module each: materials, exercises (3 tests each), three quiz questions drawn from the module materials, hint ladder, and the lecturer's feedback on the wrong quiz choices. Getting Started also has a diagram and a video. Each builds its older lessons with `legacyMaterials` and imports the `ModuleContent` type. |
| `course.ts` | `Course` and `courseFromSpec(spec)`: numbers modules by their order, derives `available` from whether the spec gives a module content, collects `studyModules`, builds `scope` (the `CourseScope` the VerifyShield reads), and refuses a spec the server could not run: no modules, a first module without content, two modules with one id, a part the spec does not list or modules out of the parts' order, a mastery threshold outside (0, 1], `Course.failuresBeforeRevision` (the spec's, or `defaultFailureLimit`). `defaultCourseId` (`intro_python`, the course every student studies until enrollment exists). `pythonCourse`, the Python course built from the spec in code: the copy the in-memory course store holds for tests. `CourseModule` also lists each module's `exerciseIds` and `questionIds`, which the student model uses to ignore evidence for removed ones. `studyModule(course, id)`, and the roadmap and redirect functions, which all take the course: `roadmapForStanding`, `presentedRoadmap` (reads the course's mastery threshold), `redirectText`. `moduleName(course, moduleId)`, the name staff are shown for a module id (a legacy id included; the id itself when the course does not list it), used by staff-review and admin. |
| `study-module.ts` | `StudyModule` (a module's content plus its id; a module has no name of its own, `CourseModule.name` is the only one) and `canonicalModuleId` (maps the old id `for_loop` to `loops`). |
| `course-outline.ts` | `courseOutline(course)`: the Course outline (`shared/course-outline`): parts in order, each module's number, name, summary, availability and quiz and exercise counts. Reads no content, so no question, test or solution reaches it. |
| `index.ts` | The interface: `courseFromSpec`, `courseOutline`, `normaliseCourseSpec`, `parseCourseSpec`, `defaultCourseId`, `pythonCourse`, `pythonCourseSpec`, `presentedRoadmap`, `redirectText`, `roadmapForStanding`, `studyModule`, `canonicalModuleId`, `moduleName`, and the types `Course`, `CourseModule`, `CourseSpec`, `ModuleSpec`, `ModuleContent`, `Exercise`, `QuizQuestion`, `StudyModule`. |

The learning parameters of the mastery estimate are not here; they are in [`student-model`](05-student-model.md),
which takes the mastery threshold from the course. The role table (which agent may propose which move) is in
[`agents`](06-agents.md).

## Verified imports

- Runtime: `course.ts` imports `python-course.ts`, `materials.ts` and `study-module.ts` (`canonicalModuleId`); `python-course.ts` imports the five `modules/*` files; those import `materials.ts`; `materials.ts` imports `retired-misconceptions.ts`; `parse-course-spec.ts` imports `course.ts`, `materials.ts`, `retired-misconceptions.ts` and `zod`. Nothing outside the folder reaches past `index.ts`.
- Type only: `shared/turn`, `student-model` (`CourseStanding`), `verify-shield` (`CourseScope`), `course-spec` (from `course.ts`, `study-module.ts`, `python-course.ts` and the module files).
- Runtime importers, through `index.ts`: `turn/handle-turn.ts`, `routes/turn.post.ts`, `routes/course-outline.get.ts`, `api/admin.post.ts` (`defaultCourseId`), `lecturer/handle-lecturer.ts` (`parseCourseSpec`, and `normaliseCourseSpec` for a stored spec or draft it hands back), `staff-review/` (`defaultCourseId`, `moduleName`), `admin/handle-admin.ts` (`moduleName`), `storage/course-store.ts` and `storage/supabase-course-store.ts` (`courseFromSpec`, which normalises a stored spec), and `cyber-security/fixture.ts` (`courseFromSpec`, building the one-module fixture course).
- Tests: `course-spec.test.ts` and `course-spec.test-d.ts` (the spec and the course built from it, and the refused and migrated misconception fields), `course-spec-intro-python.test.ts` (the refreshed course spec under `web/course-specs/`: its modules and content, kept exercise ids, its licensing note, the reference solutions, and preview and publish through the lecturer handler up to the student's opened workspace), `decide.test.ts` (`pythonCourse.scope`), `mastery.test.ts` and `course-roadmap.test.ts` (`pythonCourse`), `python-runner.test.ts` (`studyModule`, `pythonCourse.studyModules`), `study-module-quiz.test.ts` (the quiz content), `turn-endpoint.test.ts`, `lecturer-handler.test.ts`, all through `server/course`.

## Notes

- Whether a module is available is never written by hand: it is whether its spec gives it content. `study-module-quiz.test.ts` is the content test: for every available module it checks a valid correct index, an explanation, and that choice feedback is written only for wrong choices.
- The server reads the course from the database: the `courses` table holds each course's spec, and the [`storage`](08-storage.md) course store builds the `Course` from it. `python-course.ts` is where the Python course was written and the source of the first stored spec; after that, a lecturer's import changes the stored copy, not this file.
- `CourseModule` in `course.ts` (the full module record) is a different type from `CourseModule` in `verify-shield` (`id` and `keywords` only). `Course.scope` is the bridge between them.
- The refreshed Python course is one course spec, `web/course-specs/intro-python.json`: 10 modules in 5 parts over Helsinki MOOC 2026 parts 1 to 5, three exercises and three quiz questions each, with twelve of the source's diagrams stored in the `course-images` bucket under `intro_python/helsinki/` and credited in a caption. `web/course-specs/LICENSE.md` is its licensing note (edition, creators, CC BY-NC-SA 4.0 terms, what was adapted, and Think Python 3e and MIT 6.100L as corpus sources for future work). A lecturer imports it on /lecturer, previews it and publishes it through the normal flow, which recomputes stored mastery from the evidence; it keeps the exercise ids of the modules the earlier course had, so earlier evidence still counts. `python-course.ts` stays the copy tests and the in-memory store use.
