# Component: my-courses

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

A student's own enrolled courses, each with its lecturer, Course progress and the module they were last on.
Part of [server/00-overview.md](00-overview.md).

Legend: solid = runtime import, dashed = type-only import. Blue = this component, grey = another component.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  route["<b>routes</b><br/>api/my-courses.get.ts"]:::near
  myCourses["<b>my-courses/handle-my-courses.ts</b><br/>handleMyCourses"]:::comp
  staff["<b>staff/staff-role.ts</b><br/>staffRole"]:::near
  course["<b>course</b><br/>defaultCourseId, canonicalModuleId"]:::near
  studentModel["<b>student-model</b><br/>moduleStandings, needsEvidence"]:::near
  shared["<b>shared</b><br/>courseProgress"]:::near
  store["<b>storage</b><br/>course contacts, course,<br/>resume point, messages,<br/>mastery, unlocks, evidence"]:::near

  route -->|"handleMyCourses"| myCourses
  myCourses -->|"staffRole"| staff
  myCourses -->|"defaultCourseId,<br/>canonicalModuleId"| course
  myCourses -->|"moduleStandings,<br/>needsEvidence"| studentModel
  myCourses -->|"courseProgress"| shared
  myCourses -.->|"type: store interfaces"| store
```

`handleMyCourses` refuses a signed-out caller (401). It takes no course or student from the request: the courses
are those the session's own student is enrolled in, as the course contact store lists them. A lecturer or an
administrator is never a student, so their list is empty. The lecturer's email address is not sent.

Each card's **Course progress** comes from `moduleStandings` and `courseProgress`, as on the lecturer's page:
recorded and legacy unlocks count, and incomplete stored mastery is rebuilt from evidence. The last module is that
of the course's Resume point, null when there is none, the course no longer lists it or the student has not started.
Opening the workspace alone stores the first module's first exercise as the Resume point, so at that point a student
has started only if the course's evidence has a row for them or that module's conversation holds a message they
wrote; any other Resume point means started. Messages are read only then, and evidence at most once. `canOpen` is true only for
`defaultCourseId`, the one course the workspace serves. Another course whose records or spec cannot be read keeps
its card, with `0/0` progress and no last module; a failure reading the served course fails the request.

The read writes nothing and calls no model: the handler is given only the read methods of each store, one set per
course.

## Verified

- Imports: `staff/staff-role`, `request-error` (`SignInRequiredError`), `course`, `student-model`, `shared/course-progress`; types from `shared/my-courses` and the store interfaces.
- Imported by `api/my-courses.get.ts`.
- Test: `web/tests/my-courses/my-courses.test.ts`.
