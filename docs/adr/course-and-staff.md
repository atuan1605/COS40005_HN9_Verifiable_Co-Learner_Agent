# Course content and staff access

## 0004. Course content lives in the database, put there by importing a course spec

Course content (parts, modules, materials, quizzes, exercises, hint ladders, misconception responses and out-of-course keywords) moves out of the TypeScript in `web/server/course/modules/` into the database, and the only way to change it is for a lecturer to import a whole course spec. This lets a lecturer add or change a course without a code change and a deploy, while one declarative file keeps the course reviewable and exportable as a unit. The Introduction to Programming with Python course becomes the first spec and is seeded from it.

### Considered Options

- **Keep content in the repo as code**: rejected. Every course change would need a developer and a deploy, and a lecturer could never own a course.
- **Edit modules one by one in a lecturer UI**: rejected for now. It needs per-field forms and partial-state rules; a whole-file import is far smaller, and export-edit-reimport covers the same need.

### Consequences

Teacher-only content (hint ladder, misconception responses, reference solutions, the correct quiz choice) now sits in a table, so it must be readable only by the server and by the lecturer exporting the spec, never by `anon` or `authenticated`. A spec carries a `specVersion` so the format can change later without breaking stored courses.

## 0006. A lecturer edits a course draft that is published whole

A lecturer can now change a course in a structured editor, not only by importing a file. The editor works on a course draft, and import and export load into the same draft. Publishing sends the whole draft through the same validation and course history path as an import. This changes ADR 0004's "edit modules one by one: rejected for now". Lecturers found editing raw JSON hard. Publishing whole keeps 0004's guarantees: one validated spec, one history entry per change, and nothing half-applied that a student could see.

### Considered Options

- **Keep import-only**: rejected. A lecturer has to hand-edit JSON to fix one hint.
- **Save each field as it is edited**: rejected. Students would see half-edited modules, every field would need its own rules for partial states, and course history would fill with tiny entries.

### Consequences

For the MVP, publishing does not yet protect modules students have worked on. A published draft may delete, rename or reorder modules that already have evidence or unlocks. Before real students use the app, publishing (and import) should reject that: module ids are fixed once published, and a module with evidence loses its content and stays closed as not available instead of being deleted.

The draft never reaches students. Preview and validation run against the draft. The spec stays the one format for export, import and storage.

## 0009. Lecturers and administrators may review a student's code, conversations and activity

*status: accepted, partly superseded by 0013*

Until now no member of staff saw a student's code, conversations or mastery, and no screen showed the activity log. That changes: a lecturer may review the submissions (with their code), attempts, activity log, conversations, learning pattern and review signals of the students enrolled in a course they own, and an administrator may review those of any student. Our supervisor asked for this so staff can supervise learning and look into possible academic misconduct with the evidence in front of them. A student still never sees another student's anything, and never sees review signals or the raw activity log.

Three rules keep this from becoming surveillance by default. Every time a lecturer opens a student's records, the staff access log records who, which student, what and when, and only administrators can read that log. An administrator's own openings are not recorded, because the log is there for the administrator to watch lecturers' access; this also holds for an administrator who owns the course. Review signals ("a large paste", "a full solution with no runs before it") are prompts for a person to look, never a verdict, and never change mastery. Students are told plainly, on Home and the profile, that their activity, submitted code and conversations are recorded and that their lecturers and administrators can review them.

### Considered Options

- **Keep staff out of student work** (the previous rule): rejected. Staff could not tell genuine engagement from copied solutions, which the supervisor requires.
- **Show staff only aggregates or automatic misconduct scores**: rejected. An aggregate hides the evidence a fair review needs, and an automatic score would be read as an accusation.
- **Let staff read through RLS policies in the database**: rejected for now. Staff roles come from the server's email allow-lists, which the database cannot see. Staff reads go through one server component that checks the role and course ownership and writes the staff access log for a lecturer. Students' own reads are what RLS enforces.

### Consequences

Submission code is now stored; it was never stored before. The lecturer and administrator descriptions in `CONTEXT.md` changed, and "product owner" is now "administrator". Records are kept until the end of the teaching period plus one review period, and an administrator can delete one student's records completely, but never edit a single ledger row. A staff role must come from a confirmed email that the student cannot set: sign-up is disabled and email changes need confirmation from both addresses, so a student cannot turn themselves into staff.

The hosted project's Auth rules are not managed by Terraform. This repository has no Terraform configuration and no imported Supabase Auth state, so there is no plan to compare. The account owner sets the rules in the Supabase dashboard for the Sydney project `itqerroaegphqacmivhv`: sign-up off, email confirmation on, an email change confirmed by both the old and the new address, anonymous sign-in off, and manual account linking off. `supabase/config.toml` records the same rules for a local stack. The demo staff passwords are not in the README or the seed. The account owner sets new ones in the team password manager and in the GitHub Actions secrets `DEMO_OWNER_PASSWORD` and `DEMO_LECTURER_PASSWORD`, then changes the live `owner@example.com` and `lecturer@example.com` accounts to those passwords. The previous passwords remain in git history until that change.

## 0013. The owning lecturer sees each enrolled student's mastery and Course progress

*status: accepted*

Supersedes the part of ADR 0009 that kept mastery from staff, for the lecturer only.

ADR 0009 let staff review a student's code, conversations and activity, but no member of staff saw a student's mastery. A lecturer sets the mastery threshold yet could not see how any student stood against it, or who was behind. Now the lecturer of a course sees, for each student enrolled in that course, the student's **Course progress** (mastered modules out of every module the course lists, as "n/total · %" with a bar) in the enrolled students table, and the per-module mastery on the student's review page.

The lecturer sees the same stored mastery (ADR 0008) the student and the agents read, so they discuss one figure. Course progress is derived from it on each read with the same `courseProgress` the student's roadmap uses, and is never stored. The server reads it only for courses the lecturer owns; the handler sends Course progress, never the stored rows. A lecturer opening a review page still writes the staff access log. The administrator still sees no mastery: the privacy rule of ADR 0009 holds for them. Students are told on Home and the profile that their lecturers can see their mastery.

### Considered Options

- **Keep mastery from all staff** (ADR 0009): rejected. A lecturer cannot spot who is behind or judge whether the threshold is set well.
- **Show the lecturer class-wide aggregates only**: rejected. An average hides which student needs help, which is what the lecturer asked for.
- **Let the administrator see mastery too**: rejected. The administrator runs the system, not the teaching, and has no need for it.

### Consequences

The lecturer store reads `module_masteries` for the enrolled students of owned courses with the server key. The **Lecturer** entry in `CONTEXT.md` and the recording notice changed. The administrator's handlers and pages carry no mastery, and a test pins that.
