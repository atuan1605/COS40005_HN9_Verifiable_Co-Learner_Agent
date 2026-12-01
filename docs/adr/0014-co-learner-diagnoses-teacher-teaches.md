---
status: accepted
---

# The Co-learner diagnoses and the Teacher teaches

The Co-learner makes one structured model call after a sandbox-checked failed Submission, a failed editor Run or a wrong Quiz answer. A Submission supplies the exercise statement, submitted code, failed checks and matching lecturer feedback. A Run supplies the exercise and its observed error. A Quiz answer supplies the question, chosen option and any feedback the lecturer authored for that choice. The Co-learner has a five-second deadline. The stream reports analysis before the Teacher responds, with a testing stage for a Submission. Successful results skip analysis.

Both roles use the shared model by default. Administrators can save separate model names after the Teacher passes the reply and tool-call probes and the Co-learner passes the structured-response probe. Both roles use the provider, key and approved production address from the same settings row.

VerifyShield checks the reference against the student's failed Submission or diagnostic activity for the current target. It accepts or trims up to three short observations and screens their text for solution disclosure. Reference solutions stay on the server. Invalid, blocked or timed-out analysis leaves the Teacher with the original result and any lecturer feedback. The Teacher chooses its own move. An editor Run supplies no failed test for the explanation rule. The verified mistake rule and mastery use the evidence described in ADR 0010 and ADR 0008.

When the student shares code or a proposed answer in a message, the route starts analysis after the Teacher's response has been stored and its connection has finished sending or closed. Vercel keeps the invocation alive for the bounded background call. The work uses the original student message as its reference and the same VerifyShield checks. On a later turn for that exercise, the Teacher can use recent completed observations as advice. A replay of the message request uses the existing conversation.

## Considered options

- A separate conversational agent would add another student-facing voice and turn. This design uses the existing Teacher for all replies.
- Waiting for an asynchronous result would let the Teacher speak sooner. It would also make the first reply miss analysis for the work that just failed. A bounded synchronous call serves this path.
- Saving raw model input and output would ease debugging at the cost of retaining student code and unverified content. The run log keeps only checked analysis, outcome, timing and provider token counts when available.

## Consequences

The Co-learner and the Teacher share one proposing-turn allowance. PostgreSQL checks the owned Submission, activity event or student message and appends the analysis run and its accepted Mistake records atomically. The Learning pattern counts all accepted observations about one message together at the original message time. Test results and the first Quiz grade feed mastery. A correct practice answer can resolve earlier failures on the same question with no model call. The staff access and data-location decisions in ADR 0009, ADR 0011 and ADR 0013 apply to the review view.

## Staff review of Mistake records

The staff review of one student lists that student's checked Mistake records in the reviewed course. It shows the source, module, exercise or question, observation, error kind, confidence and a link to the evidence. The access rule of ADR 0009 decides who may open it: an administrator may open any student, and a lecturer may open only a student enrolled in a course they own. Unlike mastery (ADR 0013), the records are not reserved to the owning lecturer, because an administrator can already read the Submissions, activity and conversations they point to. The opening is written to the staff access log before any record is read, and a refused opening reads nothing.

An evidence link is built only from the work the review has already read for that student and course: the Submission on the same exercise, the `run_finished` or `quiz_answered` event on the same target, or the student's own message in that module's conversation. A reference that leads nowhere in that work is shown with no link. The record stays visible because PostgreSQL checked it when it was written, and the later read must not open another student's work. A student never sees Mistake records; their own view keeps only the weak spots in the Learning pattern.

The same review lists that student's Co-learner run log: for each run, the source and target, the model and VerifyShield check times, the provider's token counts, the outcome (`ok`, `timeout` or `blocked`), the verdict and the checked analysis. It is read under the same access rule and after the same access log entry, so every per-student reading of an analysis is audited. An administrator also has a cross-student run log for cost and failures. It lists the newest runs with their timings, tokens, outcome and verdict, and totals over them, but names no student and shows no analysis, so it needs no access log entry. Neither view, nor the table behind them, holds a prompt, student code or message text.
