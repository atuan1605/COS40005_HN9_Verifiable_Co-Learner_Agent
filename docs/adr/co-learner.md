# Co-learner

## 0014. The Co-learner diagnoses and the Teacher teaches

*status: accepted*

The Co-learner makes one structured model call after a sandbox-checked failed Submission, a failed editor Run or a wrong Quiz answer. A Submission supplies the exercise statement, submitted code, failed checks and matching lecturer feedback. A Run supplies the exercise and its observed error. A Quiz answer supplies the question, chosen option and any feedback the lecturer authored for that choice. The Co-learner has a five-second deadline. The stream reports analysis before the Teacher responds, with a testing stage for a Submission. Successful results skip analysis.

Both roles use the shared model by default. Administrators can save separate model names after the Teacher passes the reply and tool-call probes and the Co-learner passes the structured-response probe. Both roles use the provider, key and approved production address from the same settings row.

VerifyShield checks the reference against the student's failed Submission or diagnostic activity for the current target. It accepts or trims up to three short observations and screens their text for solution disclosure. Reference solutions stay on the server. Invalid, blocked or timed-out analysis leaves the Teacher with the original result and any lecturer feedback. The Teacher chooses its own move. An editor Run supplies no failed test for the explanation rule. The verified mistake rule and mastery use the evidence described in ADR 0010 and ADR 0008.

When the student shares code or a proposed answer in a message, the route starts analysis after the Teacher's response has been stored and its connection has finished sending or closed. Vercel keeps the invocation alive for the bounded background call. The work uses the original student message as its reference and the same VerifyShield checks. On a later turn for that exercise, the Teacher can use recent completed observations as advice. A replay of the message request uses the existing conversation.

### Considered options

- A separate conversational agent would add another student-facing voice and turn. This design uses the existing Teacher for all replies.
- Waiting for an asynchronous result would let the Teacher speak sooner. It would also make the first reply miss analysis for the work that just failed. A bounded synchronous call serves this path.
- Saving raw model input and output would ease debugging at the cost of retaining student code and unverified content. The run log keeps only checked analysis, outcome, timing and provider token counts when available.

### Consequences

The Co-learner and the Teacher share one proposing-turn allowance. PostgreSQL checks the owned Submission, activity event or student message and appends the analysis run and its accepted Mistake records atomically. The Learning pattern counts all accepted observations about one message together at the original message time. Test results and the first Quiz grade feed mastery. A correct practice answer can resolve earlier failures on the same question with no model call. The staff access and data-location decisions in ADR 0009, ADR 0011 and ADR 0013 apply to the review view.

### Staff review of Mistake records

The staff review of one student lists that student's checked Mistake records in the reviewed course. It shows the source, module, exercise or question, observation, error kind, confidence and a link to the evidence. The access rule of ADR 0009 decides who may open it: an administrator may open any student, and a lecturer may open only a student enrolled in a course they own. Unlike mastery (ADR 0013), the records are not reserved to the owning lecturer, because an administrator can already read the Submissions, activity and conversations they point to. The opening is written to the staff access log before any record is read, and a refused opening reads nothing.

An evidence link is built only from the work the review has already read for that student and course: the Submission on the same exercise, the `run_finished` or `quiz_answered` event on the same target, or the student's own message in that module's conversation. A reference that leads nowhere in that work is shown with no link. The record stays visible because PostgreSQL checked it when it was written, and the later read must not open another student's work. A student never sees Mistake records; their own view keeps only the weak spots in the Learning pattern.

The same review lists that student's Co-learner run log: for each run, the source and target, the model and VerifyShield check times, the provider's token counts, the outcome (`ok`, `timeout` or `blocked`), the verdict and the checked analysis. It is read under the same access rule and after the same access log entry, so every per-student reading of an analysis is audited. An administrator also has a cross-student run log for cost and failures. It lists the newest runs with their timings, tokens, outcome and verdict, and totals over them, but names no student and shows no analysis, so it needs no access log entry. Neither view, nor the table behind them, holds a prompt, student code or message text.

## 0017. The Co-learner gathers and analyses for the Teacher, and a plan starts on a sign

*status: accepted; amends: 0014; when the documents are searched is superseded by 0026; the plan per module is superseded by 0028*

ADR 0014 gave the Co-learner one job: diagnosing a verified failure. It now also stands between the student's records and the Teacher. When the student asks about a concept in an unlocked module, it decides whether the course's supplementary documents may help, searches them, judges the passages and hands the best ones to the Teacher, who answers and may add a reading suggestion that names one of them. Before the Teacher proposes or revises a learning plan, it writes a Planning brief: findings from the student's verified records in any unlocked module and from passages, each naming its source. Every plan step carries a reason that points to one of those findings. The VerifyShield refuses a reason or a reading suggestion with no such source. The Teacher is still the only voice the student hears.

Modules unlock in order, so a plan proposed the moment a module opens has nothing about this module to go on. The Teacher no longer proposes one then. A module gets its first plan on its first sign, which is a failed verified submission, a wrong quiz answer, or a concept question the Co-learner searched for. The student can also ask for one sooner. A module the student passes cleanly never gets a plan.

### Considered Options

- **The Co-learner also asks the student questions**, a question or two when a module opens: deferred. Students would hear two agents speaking, and ADR 0014 keeps one voice.
- **Every student message passes through the Co-learner first**: rejected. Each ordinary turn would add a model call.
- **Keep proposing the plan when a module opens**: rejected for the reason above.

### Consequences

The automatic `propose_plan` when a module opens is removed. Revisions, Start and the plan triggers stay as they are. A brief is written only before a first plan and before a revision, so ordinary turns gain no latency. Retrievals and briefs are Co-learner decisions in the decision log and show on the Agents page.

## 0020. The Co-learner owns student intelligence and the Teacher owns research

*status: accepted; amends: [0014, 0016, 0017]*

Spec #420 separates the student's cross-event findings from the evidence and course knowledge the Teacher uses
to teach. The Co-learner owns Mistake analysis, assembly of the learning pattern, earlier checked message
analyses and answered Quiz questions, the Planning brief, and read access to mastery. The Teacher owns
course-material research, including retrieval decisions and query rewriting, and every teaching move,
explanation, hint, learning-plan proposal or revision, reading suggestion and student-facing reply.
Mastery is computed and stored only by the evidence-only student model.

The Co-learner is one component reached through its interface. Each operation takes a student, course,
module and exercise scope bound by the server. Separate operations preserve today's triggers and call
order. The Learning context, version 1, carries the cross-event findings in one nested Teacher input.
The Teacher keeps current-turn evidence, course content, its plan and the study suggestion. Existing
prompt text, VerifyShield checks, decisions and student standing retain their behavior.

### Considered Options

- Keep the assembly inline in the turn handler. Rejected because ownership would remain a convention and
  student intelligence could only be tested with a Teacher and a turn handler.
- Invoke every Co-learner operation through one call on every turn. Rejected because analysis and brief
  construction have different triggers, and combining them would add calls and change latency.

### Consequences

The component import test and Teacher input contract test enforce the boundary. The Teacher's existing
mastery tool reads through the Co-learner while retaining its output and decision trace. The Learning
context is built from the records for each turn. Adding an optional field keeps the version. Removing,
renaming or changing a field's meaning requires a new version and an adapter.

Two temporary exceptions preserve behavior until the Standard RAG migration. Retrieval and query rewriting
remain in the agents component on the Co-learner model, with retrieval decisions logged as Co-learner
decisions. The Planning brief still carries findings from passages retrieved this turn or read in the plan
in force, so VerifyShield can ground a materials step's reading. This decision supersedes the research
ownership in ADR 0017 and the Co-learner Agentic RAG direction proposed in ADR 0016. The Standard RAG
migration moves retrieval implementation, and Agentic RAG follows in its own spec.

Amendment (spec #441): the Standard RAG contract step removed both temporary exceptions described above. The
Planning brief now holds only the student's verified records, and the Teacher's research findings ground plan
reasons and readings.

The Teacher output contract remains version 1, documented in the agents C4 page. Stored learning state,
proactive intervention and the single final VerifyShield gate belong to later specs.

Spec #420 originally called this decision ADR 0019. That number already belongs to Quiz retries, so the
ownership decision is recorded as ADR 0020.

## 0021. The Co-learner's state is computed from the records and runs on its own allowance

*status: accepted; amends: [0020]*

Spec 04 asked for a versioned Student Learning State that the Co-learner keeps independently of the Teacher.
Mastery already meets the brief's evidence rules: BKT runs only on sandbox evidence and quiz answers, unique
attempt ids stop an event counting twice, and stored mastery is recomputed from the whole ledger (ADR 0008,
ADR 0018). What was missing was a way to name the state the Teacher saw, a way to tell verified from
provisional failures, repeated mistakes with their provenance, and Co-learner analysis that does not depend
on the Teacher taking a turn.

We keep the Co-learner's state computed from the records at the start of each turn, as the Learning context
v1 already is, and identify it by a **State version**: a fingerprint of the newest record of each source and
the course history entry in force. It is compared only for equality and written on each new Teacher decision.
Weak-spot failures are tagged verified or provisional without changing their counts. **Recurring mistakes**
are derived by fixed rules from Mistake records, keyed by module and kind. All of these are optional
Learning context fields, so the contract stays at version 1.

The Co-learner's model analysis runs under its own daily allowance per student, on the same Hanoi-day
mechanism as the Teacher's. When the Teacher's allowance is used up, analysis runs in the background after
the notice. Chat analysis no longer waits for the Teacher to reply. When the Co-learner's own allowance is
used up, the analysis falls back to "unavailable", as after a timeout.

### Considered Options

- **A stored snapshot per student, course and module with a version counter.** Rejected because it would be a
  second stored copy that must be rewritten on every course publish and threshold change, the drift risk
  ADR 0008 handles for mastery, with nothing in this spec reading it outside the turn. A stored cache keyed
  by the State version may come with asynchronous processing (Spec 08).
- **Keep Co-learner analysis gated by the Teacher's allowance.** Rejected because the Co-learner's state
  would then update only when the Teacher speaks.
- **Run Co-learner analysis without any limit.** Rejected because the allowance exists to bound model cost.

### Consequences

The Teacher prompt changes once, deliberately, to show Recurring mistakes and provenance; provisional items
are worded as possibilities, never as a diagnosis. The migrations are additive: a new allowance kind and a
State version on decisions. Old decisions and the hash chain are untouched. Setting the Co-learner limit to 0
restores the old behaviour when the Teacher does not propose. Intervention recommendations, and whether the
VerifyShield checks Teacher claims about Recurring mistakes, belong to Specs 06 and 03.

## 0022. Editor snapshots are opt-in and never stored

*status: accepted; amends: [0011, 0014]*

Spec 05 lets the Co-learner see a student's work while they code, not only when they submit, run, answer
or send a message. The student's draft is sent to the server as an **Editor snapshot** after five seconds
without typing, at most once every thirty seconds per exercise, and only when its hash differs from the last
one sent and from the exercise's starter code. No keystroke is ever sent.

Collection is off until the student switches editor observation on in their profile, after a notice that
their draft code will be analysed by DeepSeek. The server refuses snapshots from a student who has it off.
Switching it on or off is recorded in the Activity log.

The server keeps no snapshot code. It records an `editor_snapshot` activity event holding the exercise, the
time and the code hash, refuses a hash it has already seen, and analyses the code in memory through the same
path as a message with code in it (ADR 0014): the VerifyShield analysis check, the five-second deadline and
the Co-learner's own allowance (ADR 0021). Accepted observations become provisional Mistake records whose
evidence is the activity event; staff following that link see that the code was not kept. A snapshot is
never evidence: it never counts as a verified failure and never changes mastery. The Teacher sees snapshot
findings only through the existing Learning context fields, worded as possibilities, and no proactive
message is sent (Spec 06).

### Considered Options

- **On by default, behind an updated notice**, as ADR 0011 does for conversations: rejected. Unsubmitted
  code is the most sensitive thing the system would send to DeepSeek, which keeps data in China and may
  train on it, and a draft is something the student has not chosen to show anyone.
- **Keep snapshot code for a short time** so staff can open the evidence: rejected for phase 1. It would need
  a retention job and break the promise that drafts stay on the device unless analysed.
- **A server-side queue, debounce and priority for verified events**: rejected for phase 1. Verified events
  already run on their own synchronous path; asynchronous processing belongs to Spec 08.

### Consequences

One additive migration adds the profile setting and the `editor_snapshot` event kind. A server flag turns
snapshot ingestion off, so rollback is a configuration change. The ADR 0011 notice now names draft code for
students who opt in. The Co-learner run log, filtered by the `snapshot` source, measures how often snapshots
reach the model. The Activity log still holds no drafts: only the hash is stored.

## 0025. Co-learner analysis runs from an SQS queue on a Lambda worker

*status: accepted; amends: [0021]*

Spec 08 separates Co-learner analysis from the Teacher's turn. The project runs on the team's own AWS account
in `ap-southeast-2`, where the sandbox already lives (`infra/sandbox`), so the queue and the worker use AWS
directly rather than a stand-in.

Co-learner analysis of evidence and of chat messages becomes a **Learning event**: the Nuxt server (Vercel
`syd1`) sends it to an SQS standard queue through an `EventQueue` port, using the existing server IAM user,
whose policy gains `sqs:SendMessage` on that queue only. A `colearner-worker` Lambda in Terraform beside the
sandbox consumes it through an event source mapping with partial batch responses. Its handler calls one
function, `processLearningEvents`, which runs the existing Co-learner analysis; the same function is what tests
and OffEval drive. After three receives a message moves to a dead-letter queue, which the administrator
can inspect and redrive. The envelope carries references only, never message or editor content (ADR 0022).

SQS delivers at least once and does not keep order, so correctness does not rest on it: the analysis run
store's existing duplicate result stops a second run and decision per evidence, and State stays computed from
the records (ADR 0021). The worker recomputes the State version and re-checks intervention eligibility before
delivering anything. Mastery stays synchronous. Cost is bounded by the Co-learner's daily allowance per
student and by the event source mapping's maximum concurrency. An administrator switch, off by default, turns
the queue on; off is the synchronous path and the rollback.

### Considered Options

- **An outbox table in Supabase with a Vercel worker**: rejected. It rebuilds visibility timeouts, retries
  and dead letters that SQS provides, and ties throughput to the web host.
- **SQS FIFO**: rejected. Its deduplication lasts only five minutes and per-group ordering limits throughput;
  idempotency and the State version already cover duplicates and order.
- **Lambda asynchronous invocation without a queue**: rejected. It gives no queue depth or age to watch and no
  redrive the administrator controls.
- **A stored Learning State per student**: rejected again, for ADR 0021's reasons.

### Consequences

Terraform gains the queue, the dead-letter queue, the worker function, its role and alarms on queue age. The
worker is bundled from the server's Co-learner code and needs the Supabase and model provider secrets as
Lambda environment variables. Queue depth, oldest age and dead events are read from SQS for the admin page.
The server still uses a long-lived access key for AWS; replacing it with Vercel OIDC is separate work.

## 0028. The Teacher plans a day, not a module

*status: accepted; amends: 0017, 0020*

The Learning plan covered one module, appeared only on a sign or a request, and had to be started. A module holds about seven items and modules unlock in order, so the work is nearly a line and a plan inside one module says little. A student who passed cleanly never had one. The plan is now for a day: up to three unfinished items, in course order, across the unlocked modules, made the first time the student opens the workspace that day.

The Teacher still chooses and the VerifyShield still rules, but the choice is narrow. The server lists the items the Teacher may pick from and puts the picks in course order. When the Teacher fails, is out of turns or is blocked, the server takes the next items itself, so a student always has a plan. The plan is stored, one row per student, course and day, because a model made it: working it out again on each load would call the model again and give a different plan. It is never revised.

### Considered Options

- **Fixed rules only, worked out from the records and never stored**: rejected. It is cheaper and simpler, but it cannot weigh a student's mistakes or say why an item was picked, and the plan would no longer be the Teacher's.
- **Keep the module plan beside the daily one**: rejected. Two plans on one page compete.
- **Revise the plan during the day**: rejected. Three items are too few to need it, and a plan that moves is hard to finish.

### Consequences

Start, revisions, triggers, approach and try steps, and plan readings are gone, and with them the rule that held a hint until the student had tried their approach. A plan in force is no longer a Support sign. With the check-in rollback flag set there are now no check-ins, since that flag used to leave only plan check-ins. Plans, decisions and activity stored before this stay as they are and stay readable by staff.
