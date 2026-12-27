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

## 0027. The Interviewer asks and describes, and never judges

*status: accepted*

A lecturer cannot tell from passed exercises how deeply a student understands the course, and has no time to talk to each one. InterOn lets the lecturer unlock an Interview, in which a third agent asks questions that go deeper with each answer and then describes to the lecturer what it saw.

### Decision

- The Interviewer is an agent of its own, not a mode of the Teacher. The Teacher helps; the Interviewer must not. It never says whether an answer is right, teaches or hints.
- An Interview is not Evidence. It changes no mastery, unlock or learning plan, and neither the Teacher nor the Co-learner reads it.
- The Interviewer reads the course and the student's submissions, but not mastery or Mistake records, so its analysis is an independent view and not a repeat of the Co-learner's.
- The analysis may name a misunderstanding, with the student's own words quoted, but carries no score, level, pass or recommendation. The lecturer judges.
- Fixed VerifyShield checks rule every question before the student sees it, and every analysis before it is stored. As with the Co-learner's analysis, they always run, whatever the administrator's switch says.
- The lecturer controls who may start with a lock and a start window, not with an access code. The student is already signed in, so a code would prove nothing more about who is typing.
- While an Interview is open the server refuses the student's turns with the Teacher. Outside help cannot be prevented, so the log records time taken and pasted text as facts.
- The owning lecturer reads the log and the analysis, and each opening is written to the staff access log. The administrator may read the log (ADR 0009) but not the analysis, for the reason ADR 0013 gives for mastery.

### Considered Options

- **Let the Teacher run the interview**: rejected. Its instructions, moves and hint ladder exist to help the student past a difficulty, which hides the depth the lecturer wants to see.
- **Score the interview or feed it into mastery**: rejected. Mastery rests on submissions and quiz answers that a test can check; a language model's impression cannot be checked that way.
- **Keep misunderstandings out of the analysis, since there is no right or wrong**: rejected. An analysis of depth that stays silent about a wrong idea is of no use to the lecturer.
- **An access code typed by the student**: rejected, as above.

### Consequences

The system has a third agent, with its own model name in the administrator's settings and its own cost. Students' interview answers and submitted code go to the language model provider, so the recording notice named the Interviewer. That general notice was removed from Home, the profile and the campus step in December 2026; the Interview's own start notice stays. An Interview shows how a student answered in one sitting; it does not prove that they answered alone.

## 0030. The Assistant proposes to the lecturer, and only fixed checks can stop a publish

*status: accepted*

Lecturers write and correct a whole course alone in the Course editor. Nothing told them when a quiz key was wrong or a hint gave the solution away, and a course could be published with an exercise whose own reference solution failed its tests. The Assistant agent gives them a chat beside the editor that answers questions about the draft, proposes changes and scans for Course issues.

### Decision

- The Assistant is an agent of its own, not a mode of the Teacher. The Teacher keeps solutions from a student; the Assistant must discuss them with the lecturer.
- It reads the Course draft on screen and nothing about any student.
- It proposes Suggested edits, one item each. The lecturer applies each one, which changes only the draft on screen. It never saves or publishes.
- Its output does not pass the VerifyShield and is not in the Decision log. The VerifyShield protects students, and here the reader is the lecturer, who approves every change. Fixed checks still refuse a proposal that breaks the course spec's shape, changes an id or touches something it may not edit.
- A Course issue is verified, found by a fixed check, or a suggestion, the model's opinion. Only a verified issue marks a module E and stops publishing. A language model never blocks a lecturer.
- Publishing runs the fixed checks over the whole draft first, whether or not the lecturer scanned, so skipping the scan does not get round the rule.
- An empty field is a verified issue, because students would see the gap. A module listed without content is not. Code that runs past ten seconds counts as failed. When Python itself cannot start, the lecturer may still publish, after being told that the exercises could not be checked: only a known fault blocks.
- The fixed checks run Python in the lecturer's browser, not in the sandbox. Their result is not Evidence, and scans must not compete with students' submissions for the sandbox.
- The chat and the issues are not stored. What is worth keeping is already in the draft.

### Considered Options

- **Let the Assistant edit the draft directly**: rejected. A wrong change to a quiz key is easy to miss, and students are marked by it.
- **Let suggestions block publishing too**: rejected. A model's false alarm would lock a lecturer out of their own course.
- **Warn about verified issues but still publish**: rejected. A student cannot pass an exercise whose reference solution fails.
- **Rule the Assistant with the VerifyShield**: rejected, as above.

### Consequences

The system has a fourth agent, with its own model name in the administrator's settings, and its cost on the Agents page. A lecturer has no daily limit, unlike a student, so that page is where unusual use would show. It is the first agent whose words reach a person without a VerifyShield ruling, which holds only while that person is the course's lecturer.

The publishing rule is enforced in the Course editor, not on the server, because that is where the checks run. It catches a lecturer's mistakes; it is not a security boundary. ADR 0006's gap stays open: publishing still does not protect modules students have worked on.
