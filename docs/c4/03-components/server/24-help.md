# Component: help

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

Whom a signed-in person may contact: the lecturer of each course they are enrolled in, and the person who
runs the deployment. Part of [server/00-overview.md](00-overview.md).

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  route["<b>routes</b><br/>api/help.get.ts"]:::near
  help["<b>help/handle-help.ts</b><br/>handleHelp"]:::comp
  staff["<b>staff/staff-role.ts</b><br/>staffRole"]:::near
  store["<b>storage</b><br/>CourseContactStore"]:::near

  route -->|"handleHelp"| help
  help -->|"staffRole"| staff
  help -.->|"type: CourseContactStore"| store
```

`handleHelp` refuses a signed-out caller (401). It takes no course or student from the request: the courses are
those the session's own student is enrolled in. A lecturer or an administrator is never a student, so they get no
courses, only the system owner. The lecturer's address is `courses.owner_email`, null for a course with no owner;
the name is that account's display name and the department the one that lecturer chose (both from the
`course_lecturers` view), each null when there is none. The system owner's address is server configuration (`ownerEmail`,
`NUXT_OWNER_EMAIL`), the owner account by default and null when blank.

## Verified

- Imports: `staff/staff-role`, `request-error` (`SignInRequiredError`); types from `storage/course-contact-store` and `shared/help`.
- Imported by `api/help.get.ts`.
- Test: `web/tests/help/help.test.ts`.
