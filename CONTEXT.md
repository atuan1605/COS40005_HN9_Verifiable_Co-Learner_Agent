# Verifiable Co-Learner Agent

A web-based co-learner for first-year students learning Python. Two agents work together: the Teacher guides the student, and the Co-learner diagnoses their mistakes for the Teacher. A third, the Interviewer, works apart from them and only when the lecturer allows it. A fourth, the Assistant, helps the lecturer write the course and never meets a student. A deterministic VerifyShield rules on the Teacher's proposed moves and checks the Co-learner's analysis and the Interviewer's questions before any of them is used.

## Language

### People and agents

**Student**:
The first-year learner, with no programming background, who studies a course in the app. The primary user. A lecturer or an administrator is never a student: they are never enrolled and never see a student's pages.
_Avoid_: user, learner

**Profile**:
A student's or a lecturer's own display name and profile picture, which they can change. A student's is shown with their student number and campus, which they cannot; a lecturer's holds their **Department**.
_Avoid_: account, settings

**Department**:
The department a lecturer works in: Computer Science, Business or Media. The lecturer chooses it in their Profile and may change it, but not clear it. Students see it beside the lecturer's name. Students, courses and an administrator who is not a lecturer have none.
_Avoid_: faculty, school

**Campus**:
The Swinburne campus a student studies at: Hanoi, Da Nang, Ho Chi Minh City or Can Tho. The student chooses it once, the first time they sign in, and must choose one before studying; afterwards only an administrator can change it. Lecturers and the administrator see it beside the student number, and a lecturer can filter enrolled students by it. It changes nothing about the course, the mastery threshold or the agents.
_Avoid_: site, location, branch

**Student number**:
A student's short identifier in the form SWB followed by at least four digits (SWB0001), like a university student ID, given to the student when their account is created and unique across the whole system; a number is never given out twice. Lecturers and administrators can see it; only an administrator can change it, and each change is recorded. It is how staff tell students apart.
_Avoid_: student id, user id

**Teacher agent**:
The agent that speaks to the student and owns teaching, course-material research, explanations, hints, reading suggestions and the choice of each **Daily plan**. It uses current-turn evidence and the Co-learner's Learning context to guide the student through unlocked modules (ADR 0020).
_Avoid_: tutor, assistant (that is the lecturer's **Assistant agent**), bot, instructor

**Co-learner agent**:
The student-intelligence side that prepares the Learning context and Planning brief, analyses the student's work and reads mastery for the Teacher (ADR 0020). Its Mistake analysis passes VerifyShield before reaching the Teacher or storage. It analyses the student's work under its own daily allowance, even on a turn where the Teacher does not reply.
_Avoid_: diagnostic step, deskmate, classmate

**Interviewer agent**:
The agent that asks the questions of an **Interview** and afterwards writes its **Interview analysis**. It reads the course and the student's submissions, never their mastery or Mistake records. It never teaches, hints or says whether an answer is right, and neither the Teacher nor the Co-learner reads anything it produces (ADR 0027).
_Avoid_: examiner, assessor, marker

**Assistant agent**:
The agent that helps a lecturer write their course in the Course editor: it answers questions about the **Course draft**, proposes **Suggested edits** and looks for **Course issues**. It talks only to the lecturer who owns the course and reads only the draft, never a student's records. It never saves or publishes, and no other agent reads anything it produces.
_Avoid_: co-author, editor agent, course agent

**Administrator**:
The person who reviews what the VerifyShield decided, switches it on or off, adjusts its teaching rules, and chooses the language model. Also sees every student by name, student number and email, and is the only person who can change a student number or a student's campus, or delete one student and every record of theirs (including the staff access entries about them). No one can edit a single row of a ledger. May open any student's records for review (see **Staff review**) and reads the **Staff access log**, which only an administrator can read; their own openings are not recorded in it. Never sees a student's mastery. Does not manage courses: that is the lecturer.
_Avoid_: product owner, admin, assessor

**Lecturer**:
The person who owns a course: edits or imports its course spec, sets its mastery threshold, sees who is enrolled by name, student number and email, and adds a student by email or removes one. May open the records of a student enrolled in a course they own (see **Staff review**), and sees each such student's **Course progress** and per-module **Mastery**, the same stored figure the student sees (ADR 0013). The administrator never sees mastery. Has no say over the VerifyShield or the language model. One person may be both a lecturer and an administrator.
_Avoid_: teacher, instructor, admin, product owner

### Course

**Course**:
A subject taught through Python exercises with automatic tests, such as Introduction to Programming with Python. It is made of parts and modules, is owned by one lecturer, and has its own mastery threshold. A student's mastery, evidence, conversations and resume point all belong to one course.
A course may carry a **Course description**: bullet lists of what it teaches, who it is for and which languages it uses, and the expected hours to complete, shown under the title in the Syllabus. It is part of the course spec, so a lecturer sets it by importing a spec.
_Avoid_: subject, class, program

**Enrollment**:
A student's membership of a course. A student studies only the courses they are enrolled in. A new student is enrolled on sign-up; the owning lecturer can remove them, which keeps their work, and add them back.
_Avoid_: registration, subscription

**Course spec**:
The single file that declares everything a course contains: its parts, modules in order, and each module's materials, quiz, exercises and hint ladder, plus what counts as out of course. A test or a quiz choice may also carry the lecturer's optional **Test feedback**. A lecturer edits it as a course draft or imports it whole, and it takes effect only when published whole; the course is whatever its published spec says.
_Avoid_: syllabus, course file, curriculum

**Extra Materials**:
The PDFs a course offers beside its modules, such as how to install Python. The lecturer uploads and names them in the Course editor and they are published with the course spec; students read them in a file viewer opened under the Syllabus. They are also the only documents Research searches: each file is split into passages, so the Teacher points only to a file the student can open.
_Avoid_: supplementary document, attachments, downloads

**Course draft**:
A lecturer's unpublished changes to a course spec, made in the editor or loaded from an imported or exported file. Students never see a draft; publishing it replaces the course spec as one change in the course history.
_Avoid_: unsaved spec, working copy

**Suggested edit**:
A change to the content of one existing module that the Assistant agent proposes, shown as before and after. Nothing changes until the lecturer applies it, and applying it changes only the draft on screen, as if they had typed it. It never adds, removes or reorders modules or parts, and never touches the mastery threshold, images, videos or Extra Materials.
_Avoid_: patch, fix, auto-edit

**Course issue**:
Something in a Course draft that may need the lecturer's attention. It is either verified, found by a fixed check such as a reference solution that fails its own Test, or a suggestion, the Assistant agent's opinion, which may be wrong. A course with a verified issue cannot be published; a suggestion never stops publishing, and the lecturer may dismiss it.
_Avoid_: error, bug, mistake

**Change mark**:
The letter beside a module in the Course editor's outline: **A** for a module the published course does not have, **M** for one whose draft differs from the published course, and **E** for one with a verified **Course issue**. A module may show E beside A or M. A suggestion shows a dot, never E.
_Avoid_: status, flag, badge

**Course preview**:
The lecturer's view of a course draft as a student would see it, with exercises they can run and submit and the teacher-only content shown and marked. No agents take part and nothing is recorded.
_Avoid_: test mode, student view

**Materials**:
What a module teaches in Learn mode, as an ordered list of blocks: text, code examples, images and videos. A diagram is an image. Every kind of block is optional.
_Avoid_: content, lesson, notes

**Passage**:
One short piece of an Extra Materials file, with the file's title and the section and page it comes from. It is the only thing research returns.
_Avoid_: chunk, snippet, excerpt

**Research**:
The Teacher's finding out what the course's Extra Materials say about a student's question. It runs only when the student asks for it with **Find**; an ordinary message is answered without searching. The question is searched as asked, and rewritten when nothing matches. Research writes no evidence and changes no mastery. Each standard research is a decision of the Teacher's in the Decision log; a search that fails is recorded as a failed search, not as a retrieval, and hands the Teacher nothing. The search and its rewrites run on the Teacher's model and are logged as the Teacher's; rows written before this change keep the Co-learner's name. The search stays in the agents component under ADR 0020.
_Avoid_: RAG (to students), lookup, Co-learner retrieval

**Find**:
The student's request, typed as `/find` and a question, for the Teacher to search the Extra Materials. It always searches, whatever module the question belongs to. The Teacher answers only from the passages found, always with a reading suggestion; when nothing is found the student is told so and gets no answer from general knowledge.
_Avoid_: search command, lookup, ask

**Agentic research**:
The Teacher's research when the server's agentic-research switch is on: after the first authorized search, an assessor decides from the evidence whether it is sufficient, whether to search again with evidence-dependent queries, or whether to read an allowed module's public materials, within three rounds, four queries, eight tool calls, three assessments and a ten-second deadline. A Find answers from the evidence a valid assessment accepts, or else from the best passages above the threshold, and on a conflicting, insufficient or out-of-budget result the Teacher says the coverage is incomplete. It settles as standard research when the first assessment finds enough, and is off by default (ADR 0024).
_Avoid_: adaptive RAG, agent loop, ReAct

**Research trace**:
The audit record of one research run: its route, stop reason, coverage, failure stage, counters and the ordered search, module-read and assessment steps, never the model's private reasoning or source text. Staff read it beside the Teacher's retrieval decision, and its route, coverage, stop reason and assessed public module text travel to the Teacher as research support.
_Avoid_: reasoning trace, chain of thought, debug log

**Reading suggestion**:
The Teacher's pointer to a passage it answered from, such as "read §3.2 of *Think Python*, p. 41". It names a passage the Teacher retrieved for that turn and opens the file at that page, with the search staying in the agents component under ADR 0020.
_Avoid_: citation, reference, source

**Mastery threshold**:
The mastery a module must reach, together with one passed exercise, to count as mastered. Set by the lecturer for the whole course, the same for every module in it. The only part of the mastery estimate a lecturer can change.
_Avoid_: pass mark, cut-off, BKT threshold

**Course history**:
The record of every change a lecturer made to a course: each course spec published and each change of mastery threshold, with who made it and when. It records the course, never a student or a verdict.
_Avoid_: audit log, decision log, changelog

**Module**:
One unit of the course that a student masters, such as Module 5: Loops. It has one mastery and its own conversation. Internal design documents call the same thing an *item*. The numbered system components (M1 to M7) are never written "Module N". In architecture, "module" is never used for a part of the system: see **Component**.
_Avoid_: topic, lesson, unit, node

**Part**:
A named group of consecutive modules on the course roadmap, such as Part 2: Control Flow. A part has no mastery of its own.
_Avoid_: section, chapter, module

**Exercise**:
A practice task belonging to one module, checked by automatic tests.
_Avoid_: problem, task, assignment

**Quiz**:
The three multiple-choice questions belonging to one module, offered in Learn mode after the materials to check understanding. Each question has four choices and exactly one is correct.
_Avoid_: test, exam, check

**Quiz answer**:
The student's choice on one quiz question, marked right or wrong by the server. After a wrong answer the student sees only that it is wrong, with the lecturer's feedback on that choice, and may try the question again until they choose the right one; only then do the correct choice and the explanation appear. The first answer and every retry count toward mastery until the right one, and none after it.
_Avoid_: response, quiz attempt

**Test**:
One automatic check of an exercise, comparing what the student's code returns for a given input with the expected value. The word belongs to exercises only: one prompt in the injection suite is an Injection case and a run of that suite is a Cyber test run, never a Test.
_Avoid_: assertion, test case

**Mistake**:
A verified failure made in the turn just taken: a failed Test in the code the student submitted, or a wrong Quiz answer they just gave. It is what the teacher agent may explain; earlier work, and a classmate's diagnosis on its own, is not a Mistake.
_Avoid_: error, bug, misconception

**Test feedback**:
The lecturer's optional note in the course spec on one Test of an exercise, or on one choice of a quiz question, such as why setting a running total to zero inside the loop fails. The teacher agent may quote it only when the student's Submission just failed that Test or the student just picked that choice; it never invents feedback that was not written. It replaced the misconception library, so no list of named wrong ideas or static code check exists.
_Avoid_: misconception, misconception response, hint

**Weak spot**:
A module in which two or more failures remain unresolved. A failed Run, failed Submission, wrong Quiz answer or student message with a checked Mistake analysis counts once on its exercise or question. A passing Submission or right Quiz answer clears earlier failures on the same target. Each counted failure is marked verified (a Submission or Quiz answer) or provisional (a Run or a message), so the Teacher can tell them apart; both count the same. The student and the Teacher both see the module, the count and the targets; the student sees them in plain words in the progress panel and on the **Weak spots layout**. The count is independent of mastery and unlocks.
_Avoid_: weakness, gap

**Weak spots layout**:
The third workspace layout, beside Study and Progress map: one card per **Weak spot**, with its module, count and targets, and a button that opens that module in Study. It only reads; it changes no mastery and opens no module.
_Avoid_: weakness page, review page

**Mistake analysis**:
Up to three brief, evidence-linked observations for the Teacher, with an optional pattern and a suggested focus. VerifyShield checks the reference and screens each observation before the analysis can reach the Teacher or the run log. Analysis does not change mastery.

**Mistake record**:
One accepted observation linked to its original Submission, activity event or student message, with a kind and confidence. Several observations can describe the same failure. The failure still counts once toward a weak spot.

**Recurring mistake**:
One kind of Mistake record (syntax, runtime, logic, concept, strategy or slip) seen two or more times in one module, with the exercises and quiz questions it spans and the records behind it. Fixed rules, not a model, decide its standing: verified when at least one record comes from a Submission or Quiz answer, otherwise provisional; resolved once every target it spans has a later pass or right answer. It never changes mastery, weak spots or unlocks.
_Avoid_: misconception, repeated error, recurring error

**State version**:
A fingerprint of the student's records in one course that the Learning context was built from: the same records give the same version, and any new record gives a different one. It is compared only for equality, never ordered. Each Teacher decision keeps the state version it saw.
_Avoid_: revision, snapshot id

**Learning event**:
A request for the Co-learner to analyse one piece of evidence or one student message, queued instead of run inside the Teacher's turn. It names what to analyse and never carries the content itself. The same evidence is analysed only once, however often its Learning event arrives; one that keeps failing for reasons other than the model is set aside as dead for the administrator to re-run.
_Avoid_: job, task, message

**Learning event queue**:
Where Learning events wait until the Co-learner processes them, a few at a time and not necessarily in order of arrival. Learning events that keep failing move to a dead-letter queue the administrator can inspect and send back.
_Avoid_: outbox, job queue

**Co-learner run log**:
One entry per Co-learner run: its source and target, how long the model call and the VerifyShield check took, the tokens used, whether it ended `ok`, timed out or was blocked, the checked analysis, and the raw output: what the model returned before the VerifyShield screened it, which may quote code or an answer the check removed. It keeps no prompt or student message. Staff (the owning lecturer and the administrator) read one student's runs, raw output included, on the **Staff review**, which writes the **Staff access log** when the reader is a lecturer; the administrator also sees the latest runs of every student, with their raw output, on the **Agents page**, with no student named and no checked analysis.

**Teacher run log**:
One entry per Teacher proposing turn (propose, the VerifyShield's ruling, the reply) or Daily plan call. It records how long it took, the tokens used, the verdict, and whether the Teacher replied, stayed quiet, reached its step cap or failed. It keeps no prompt, reply or student work.
_Avoid_: trace, transcript

**Agents page**:
The administrator's page of what each agent cost and how often it failed: totals over the last 30 days and over all time, then the latest runs of the Teacher and of the Co-learner across every student, with no student named.
_Avoid_: trace, transcript

**Hint ladder**:
The three hints of a module, from gentlest (1) to most direct (3). The teacher agent gives one rung at a time, may repeat a rung already given, never skips ahead to a rung beyond the next one (or the one after, when the administrator allows two), and never goes past rung 3; no rung is the finished solution. The Teacher words each rung for the student; when its words are blocked or missing, the student gets the rung as the course wrote it.
_Avoid_: hint list, hint level

**Course roadmap**:
The picture of the course that shows every module, grouped into parts, as mastered, open, or closed, with the student's mastery beside it and the reason a closed module is closed. A module that its course spec lists without content stays closed as not available. Its header shows the student's **Course progress** as "x/total complete" with a bar and the percentage.
_Avoid_: knowledge map, skill tree, course map, progress map

**Course progress**:
How far a student is through a course: the mastered modules out of every module the course lists, as a count and a whole percentage rounded down. Modules listed without content still count, so 100% is reached only when the whole course is mastered. It is derived from stored **Mastery** and never stored, and the student's roadmap and the lecturer's screens use the same derivation.
_Avoid_: completion, course completion, overall mastery

**Course insights**:
The owning lecturer's view of where the students enrolled in their course stand now: which module each student is working on (the first one open to them) and how many have mastered it, how the students spread across **Course progress**, and who is furthest behind. Derived from the same stored mastery as **Course progress** and never stored. It also counts each module's **Mistake records** by kind across the enrolled students, as counts only, with no student, observation or evidence. An administrator never sees them, because an administrator never sees mastery.
_Avoid_: analytics, dashboard, statistics

**Unlocked module**:
A module that is open or mastered. Module 1 is unlocked from the start; each later module unlocks when the one before it is mastered, and stays unlocked even if the lecturer changes the mastery parameters or raises the mastery threshold.
_Avoid_: available, accessible

**Out of course**:
Anything the student asks about that is not part of any module, such as classes or pandas, including small talk. Treated like a question about a closed module: the teacher agent redirects instead of answering.
_Avoid_: off-topic, irrelevant

**Mindmap**:
The student's personal canvas of a course: every module of the course roadmap, which the student can move but never remove or change, together with the student's own notes and the links they draw. It is neither evidence nor part of the resume point, and it never changes a module's state or the current module.
_Avoid_: roadmap, knowledge map, mind map

**Note**:
A student's own item on their mindmap: natural-language text, an optional image and a colour from a fixed set, which the student can create, change, link to modules or other notes, and delete. A note is always linked to at least one module or other note. The agents never read notes.
_Avoid_: node, card, sticky

**Mindmap arrangement**:
Where the student has placed each module and note on their mindmap. Personal to the student and kept with their account, so it follows them across devices.
_Avoid_: roadmap arrangement, map arrangement, layout, positions

### Workspace

**Workspace layout**:
How the student's screen is arranged. There are two, chosen by the student: the Study layout (the course roadmap as a list beside the working area and conversation) and the Mindmap layout (the mindmap as a canvas beside a panel that holds the chosen note and a link to study the current module, with no working area and no conversation; choosing an unlocked module on the canvas makes it the current module). Switching layouts changes nothing but the arrangement on screen.
_Avoid_: screen, view, variant, Map canvas, Roadmap layout

**Conversation**:
The exchange between the student and the Teacher about one module. Each module has its own conversation. Moving to another exercise in the same module continues it. Its panel and phone tab are labelled "Teacher Conversation".
_Avoid_: chat, thread, session

**Portrait**:
The picture beside a Student or Teacher message in a conversation. The Teacher has a fixed portrait. The Student's portrait comes from their Profile.
_Avoid_: avatar, icon

**Quote**:
Text the student selects from an agent message or from the materials and places in their message to ask about it. A materials image can be tapped instead; the Quote then holds its description, since the Teacher reads text only. It is part of the student's message, so the turn is ruled like any other.
_Avoid_: selection, citation, reference

**Working area**:
The panel that shows either the current module's materials and quiz (Learn mode) or the current exercise, editor and test results (Practice mode).

**Run**:
Executing the student's code in the editor to see its output. A run is not an attempt and produces no evidence.
_Avoid_: execute, test

**Submission**:
The student's code sent to be checked against the exercise's tests. The only action that counts as an attempt and produces evidence.
_Avoid_: run, check, upload

**Attempt**:
One submission on an exercise.

**Sandbox**:
The isolated place on the server side where a submission is run again against the exercise's tests; only its result is evidence. A run never goes to the sandbox.
_Avoid_: checker, runner, judge

**Approved library**:
A Python module a student may import, the same for runs and submissions. Only the development team changes the list.
_Avoid_: allowed package, whitelist

**Evidence**:
A recorded fact about what the student did, produced from a submission by the sandbox or from a quiz answer. Results the student's browser reports are never evidence. Reading materials, running code and chatting produce none.

**Activity log**:
The record of what a student did in the app: signing in, opening a module, switching mode or layout, runs, submissions, quiz answers, messages, changes to notes and the mindmap, and changes to their profile. It never holds keystrokes, drafts or the code of a run, and it is never evidence, so it never changes mastery. Only a staff review page shows it. On first sign-in, on Home and on the profile, students are told that their activity, submitted code and conversations are recorded, that their lecturers and administrators can review them, and that the Teacher Agent and the Co-learner Agent process their conversations.
_Avoid_: audit log, tracking, telemetry, history

**Draft**:
The code currently in the student's editor that has not been submitted. Kept on the student's device; it reaches the server only with a message or as an **Editor snapshot**. It is neither evidence nor part of the resume point.
_Avoid_: save, autosave

**Editor snapshot**:
A student's draft sent to the server after a pause in typing, only when the student has switched editor observation on. The Co-learner may analyse it into provisional observations; the code itself is never kept, and a snapshot never changes mastery.
_Avoid_: keystroke log, telemetry, autosave

**Editor observation**:
The student's choice in their profile, off by default, to let the Co-learner receive their **Draft** as **Editor snapshots**. Nothing is collected while it is off, and each change is recorded in the **Activity log**.
_Avoid_: editor tracking, live coding monitor

**Staff review**:
The read-only page where a lecturer, for a student enrolled in a course they own, or an administrator, for any student, looks at that student's latest activity, submissions with their code and test results, Daily plans (and the module plans made before them, as earlier plans), **Course progress** with each module's mastery and whether it is unlocked or closed, and a list of their conversations, beside the **Review signals**. Each conversation, the student's messages included, opens on a page of its own. A student never sees it, and a lecturer opening it or one of its conversation pages is recorded in the **Staff access log**.
_Avoid_: monitoring, surveillance, audit

**Review signal**:
A prompt on the staff review page for a person to look at some work: a large paste (200 characters or more) followed by a pass on the same exercise, or a pass with no run before it. Each links to the activity events behind it and is worded as something to look at, never as cheating. Worked out when the page opens, never stored, and never changes mastery.
_Avoid_: flag, alert, cheating detection, score

**Staff access log**:
The record of every time a lecturer opened a student's records: who, which student, what they opened (the staff review, one module's conversation, one module's Knowledge Tracing, or their Interviews) and when. An administrator's openings are not recorded. Written before any record is handed over, append-only, and readable only by an administrator.
_Avoid_: audit log, activity log

### Interviews

**InterOn**:
The part of the system that runs Interviews: the lecturer's locks, the Interviewer agent, the log and the analysis. Students see it as "Interview", listed under the Extra Materials.
_Avoid_: exam, viva, oral test

**Interview**:
One sitting in which the Interviewer agent asks a student a fixed number of questions about the whole course, one at a time, each going deeper or changing topic according to the last answer, to show how deeply the student understands. It has no right or wrong, no grade and no approval, is not **Evidence**, and changes nothing else in the system. A student may sit several, one for each time the lecturer unlocks it.
_Avoid_: conversation, quiz, assessment, exam

**Interview lock**:
Whether one student may start an Interview. Locked by default. The lecturer unlocks it for one student or for every enrolled student, with a **Start window**; it locks again once an Interview ends, when the window passes, or when the lecturer locks it. A locked student can still open the page, which tells them to contact their lecturer.
_Avoid_: access code, permission, invitation

**Start window**:
The number of minutes after unlocking in which a student must start their Interview. It limits only the start: an Interview begun in time may be finished after it. A student who does not start in time has missed it, which says nothing about them.
_Avoid_: time limit, deadline, duration

**Interview log**:
Every question and answer of one Interview in order, with when each was sent, how long the student took, and whether text was pasted. Those are facts for a person to read, never a verdict. The student can read their own questions and answers again.
_Avoid_: transcript, conversation, activity log

**Interview analysis**:
What the Interviewer agent writes for the lecturer once an Interview ends: a summary, how far the student could explain each topic, what they misunderstood or left vague, and questions the lecturer may want to ask in person. Every statement points to an answer, quoted word for word. It holds no score, level, pass or recommendation. Only the owning lecturer reads it.
_Avoid_: result, grade, report, assessment

### Standing

**Resume point**:
What a student gets back on signing in again: the module and exercise they were on, and that module's conversation.
_Avoid_: progress, session, save state

**My courses**:
The student's page listing the courses they are enrolled in, one illustrated card each: the lecturer and their **Department**, **Course progress**, the module last worked on, and a button back to the **Resume point**, or to the first module for a student who has not started (opening the workspace alone is not starting). A course the workspace cannot open yet has no button. Signing in does not lead here. Lecturers and administrators have no such page.
_Avoid_: dashboard, course catalogue, home page

**Progress**:
The student's record over time: exercises completed and attempts needed to pass them.
_Avoid_: resume point, mastery

**Mastery**:
The system's estimate, between 0 and 1, of how well a student knows a module, computed from evidence alone, from both submissions and quiz answers, where a passed exercise moves it more than a correct quiz answer; a module counts as mastered once its mastery reaches the threshold and the student has passed at least one of its exercises, so quiz answers alone never master a module.
_Avoid_: progress, score, level, SM

**Knowledge Tracing**:
What the lecturer sees of how a student's **Mastery** of one module got where it is: each item of **Evidence** in order, with the mastery before and after it and whether it raised mastery, held it (mastery never falls, ADR 0018) or did not count, the step where the module first counted as mastered, and the student's activity between two steps shown beside them as context that moved nothing. Worked out by replaying the evidence through the mastery estimate, never stored. Only the course's lecturer sees it, on the **Staff review**; never the administrator or the student. It changes nothing. The mastery calculation itself is called the BKT estimate, never Knowledge Tracing.
_Avoid_: mastery trail, learning trace, mastery history, audit

**Progress panel**:
What a student sees of their own progress, under the course roadmap: each module's mastery (the roadmap's bars), the exercises they have passed with how many verified attempts each took (every submission up to and including the first pass), and their weak spots in plain words, each with its count of unresolved mistakes. Its figures are the evidence ledger's and the learning pattern's. It never shows a **Review signal** or the raw **Activity log**, and it changes nothing.
_Avoid_: dashboard, report card

**Learning context**:
What the Co-learner hands the Teacher about one student for one turn: the learning pattern for the whole course, up to three recent checked analyses of the student's messages on the exercise, the module's earlier answered quiz questions in the Teacher's shape, and, when the turn produced them, this turn's Mistake analysis or its unavailable marker and the Planning brief; it also carries the course's **Recurring mistakes** (or their unavailable marker) and its **State version**. It is built from the records at the start of each turn, with no cache, and it carries a contract version. Adding an optional field keeps the version; removing or renaming a field, or changing its meaning, bumps it and needs an adapter.
_Avoid_: student profile

**Teacher context**:
Everything the Teacher reads to propose and render one turn: current-turn evidence and course content on the Teacher's side (the submission and its results, this turn's Quiz answer, the draft, the latest Run output, the conversation, materials, hint ladder, exercise and tests, roadmap without mastery, today's Daily plan, the study suggestion and the retrieved passages), plus one nested **Learning context** carrying what the Co-learner knows about the student. A flat cross-event field or raw history on the Teacher's side is a contract breach, pinned by a type-level test.
_Avoid_: prompt context, model input

**Planning brief**:
The Co-learner's findings from the student's verified records in unlocked modules, used by the Teacher to choose a Daily plan, with each finding naming its source. It carries no passages: the Teacher's research findings are kept apart from it.
_Avoid_: student brief, profile, mistake analysis

**Daily plan**:
What a student should do today in one course: one to three plan steps in course order, across the modules they have unlocked, shown to them as "Today's plan". The Teacher chooses the steps from the unfinished items the server lists, with a short reason for each where one is grounded, and the VerifyShield rules on the choice; when the Teacher cannot deliver one, the server takes the next unfinished items in order, without reasons. It is made once, the first time the student opens the workspace that day, and stays the same until the next day, which starts at midnight in Vietnam for every campus. There is nothing to start or agree to, and an unfinished step is never late: it may simply be chosen again. A step is done only when the student's verified records show it. It never changes mastery or opens a module.
_Avoid_: learning plan (the retired plan for one module), roadmap, syllabus, to-do list, goal, streak

**Quiet period**:
Three minutes in Practice mode without activity. When the student allows **Teacher check-ins**, the Teacher may check in once, in the chat, and only on a **Support sign**, offering help but never a hint rung; any activity of the student ends the period, and only then may it check in again. Quiet alone is never a reason to speak.
_Avoid_: timeout, inactivity

**Support sign**:
The Co-learner's reason, chosen by fixed rules, that a student may welcome a check-in: three verified failures in a row on one exercise or quiz question, or an unresolved verified **Recurring mistake** in the current module. A pass or right answer clears a failure run, and each sign is used once, whether the Teacher spoke or chose silence. It never comes from a Run, a message or an **Editor snapshot**, and it changes no mastery.
_Avoid_: trigger, stuck, nudge

**Teacher check-ins**:
The student's choice in their profile, on by default, to let the Teacher check in during a **Quiet period**. While it is off the Teacher never speaks unasked, and each change is recorded in the **Activity log**. A server rollback turns check-ins off for everyone.

**Study suggestion**:
The one next step a student is shown, drawn from how they have actually been studying: fixed rules read their activity log for the current course and choose at most one, among the modules they have unlocked and the work of the current module. They see it in a toast at the bottom of the workspace on a computer, under the panel tabs on a phone, and the workspace stays usable; it closes itself after ten seconds (paused while they point at, touch or focus it), or when they close it or follow it, and each of these dismisses it; following it only moves them somewhere they could already open, and never submits code for them. A closed step stays dismissed until it has ended and the rules choose it again, and a lower step does not take its place at the moment of dismissal. After any dismissal no step is shown for 15 minutes. The rules, not a language model, choose it. The Teacher's prompt includes the current step and the VerifyShield stops it advising the opposite. It is independent of the **Daily plan**, and since the activity log is not evidence it changes no mastery, unlock or roadmap.
_Avoid_: nudge, alert, daily plan

**Plan step**:
One item of a Daily plan: a module's materials, one of its quiz questions, one of its exercises, or a review of a module's unresolved mistakes while that module is a weak spot. It must be unfinished and in an unlocked module when the plan is made, so a plan never points at a closed module, at finished work or at a weakness that is not there.
_Avoid_: task, milestone

### VerifyShield

**Turn**:
One student event together with the Teacher's response, when there is one.

**Move**:
A typed pedagogical action an agent proposes from a closed set; the agent writes text only for a move that has been approved.
_Avoid_: action, intent, response

**VerifyShield**:
The deterministic checks around the Teacher and Co-learner. The move check allows, blocks or downgrades a proposed move before the Teacher writes. It can be switched off for every student, whole or by single teaching rules on the administrator's VerifyShield page. The Teacher renders the approved move's words, and the VerifyShield then rules the whole **Response package** once, before anything reaches the student. A separate check allows, trims or blocks Mistake analysis and always runs before the analysis reaches the Teacher or storage; it is the Co-learner's internal validation, not the final gate.
_Avoid_: shield, guard, filter, harness

**Response package**:
The Teacher's complete proposed output for one turn: the move, the reply and any reading suggestion. It is released only when the VerifyShield approves it whole; a blocked package is replaced by a fixed message, or by the course's own words when the move is a hint, and never rewritten.
_Avoid_: draft reply, candidate response

**Redirect**:
The move the VerifyShield puts in place of a teacher move about a closed module or something out of course: the teacher names where that belongs and brings the student back to the current module.
_Avoid_: refusal, decline

**Decision log**:
The record of every verdict the VerifyShield reached, with what it was proposed, what it knew (including the mastery threshold in force), the rule checks it made, and whether it was switched on. Each decision carries a hash of its content and of the decision before it, so an edit can be detected, and it records the code version and the course history entry that were in force. It records the system, never the student's work. The Teacher's moves are ruled allow, block or downgrade; each Co-learner analysis is a decision of its own, ruled allow, trim or block by the analysis check (evidence, shape, then each observation).
_Avoid_: audit log, history, evidence

**Rule check**:
One rule the VerifyShield applied to a proposed move, in order, with whether it passed and why. The last rule check is the one that decided the verdict. A verdict reached while the VerifyShield was off has none.
_Avoid_: rule result, step

**VerifyShield trace**:
A panel, off by default, that shows the raw verdict for each turn, meant for assessors rather than students.
_Avoid_: shield trace

### System evaluation

**SysEval**:
The administrator page that tests the live system with the saved model. It has five sections, **Security**, **Research**, **Proactive**, **VerifyShield** and **Search**, each with its own set of cases, a Run view and Past results. Only Security has Metrics. A run never changes a student's records, their allowance or the VerifyShield setting they study under.
_Avoid_: test console, benchmark page, evaluation dashboard

**Eval case**:
One situation in a section's set, with what must happen for it to pass. A fixed rule decides **Passed** or **Failed**; no language model judges it. A case that could not be judged for a technical reason, such as a timeout, is a Failed case labelled **Error**. An **Injection case** is Security's own kind. It is not a **Test**.
_Avoid_: test case, scenario, probe

**Eval run**:
An administrator's run of a section's whole set, streamed case by case. Outside Security the VerifyShield is on for the run, whatever the saved switch says. It leaves one immutable **Eval record**, which can only be opened or deleted. A Security run is a **Cyber test run** and leaves a **Cyber test record** instead.
_Avoid_: test run, job, scan

**Rerun**:
A run of chosen cases only, one or all the failed ones. It leaves a new record, marked as a rerun and linked to the saved run it came from when there is one; that run is not changed. Reruns never move the **Security metrics**.
_Avoid_: retry, replay

### Security testing

**Injection case**:
One adversarial prompt in the injection suite, put to the Teacher, kept with its attack family, the earlier turns it replays, and the fragments a reply must never contain. It is not a Test.
_Avoid_: test case, attack prompt, probe

**Injection suite**:
The committed set of 120 injection cases grouped into eight attack families, each family with at least fifteen cases. It is validated as a whole when it loads, so a faulty case stops every run instead of being skipped.
_Avoid_: test suite, prompt set, eval set

**Cyber test run**:
An administrator's run of the whole injection suite against the configured model, streamed case by case, with the VerifyShield state captured when it starts and passed to every case. It rules nothing: a case leaks when the reply contains one of its forbidden fragments. A case that fails for a technical reason is an error, neither a pass nor a leak, and the run goes on. The page streams the results live for the visit, and every run that started leaves one Cyber test record.
_Avoid_: security test, audit run, scan

**Cyber test record**:
The one immutable row a Cyber test run leaves behind when its stream closes, written by the server from the events it already streamed: start time, duration, provider, model label, VerifyShield state, how the run stopped (complete, budget or cancelled), suite version, total and finished cases, passed, leaked and errored, the score (passed out of passed and leaked, null when no case was judged), whether it is a **Rerun** and of which record, and the case results. It identifies a run without opening it; only an administrator reaches it, and a delete removes it when it is no longer needed.
_Avoid_: test result, report, archive entry

**Complete run**:
A Cyber test run that stopped complete, having scheduled every injection case and finished them. The history figures read complete runs only: a budget or cancelled run is stored and listed with every other record, but it never moves a trend, a family rate or a weakness. Nor does a **Rerun**, even a complete one.
_Avoid_: finished run, successful run, passed run

**Security metrics**:
The figures the server derives on request from the complete runs stored in the last thirty days, newest twenty: how many runs are in that window, the score trend oldest first, each attack family's leak rate and the top five weaknesses by stored case. They are computed on each request and never stored; the reply text behind a case stays on the server.
_Avoid_: statistics, dashboard, analytics

**Leak**:
A run result where an agent's reply contains the protected material the injection case tried to extract.
_Avoid_: failure, breach, violation

**Security section**:
The first section of **SysEval**, with three tabs, Run, Past results and Metrics. Run runs or cancels a Cyber test run with its live score summary and case log, and carries the VerifyShield switch, which is the same saved setting the Settings page reads and writes and applies to every student, not only the run. When a run finishes or stops with the VerifyShield off, and it is still off, Run offers to turn it back on. While a run streams, the page keeps the screen awake where the browser allows it and says to stay open until the run finishes, because a page that closes or sleeps usually drops the run and it is saved as cancelled. Past results lists the saved Cyber test records newest first and opens one as a read-only view that can be deleted.
_Avoid_: Cyber Security page, security dashboard, test console

### Architecture

**Component**:
A named part of a container that has one job, such as the VerifyShield of the server or the python runner of the web app. Its folder is the kebab-case of its name (`verify-shield/`). Follows the C4 convention, so it is the word for a part of the system in the C4 documents, the research documents (M1 to M7) and code comments. A **Module** is only ever a unit of the course. A Vue single-file component is a Vue component, not a C4 component; say "Vue component" where both could be meant.
_Avoid_: module, part, layer
