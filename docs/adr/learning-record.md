# Evidence, mastery and mistakes

## 0002. Evidence is the submission's reported test results

*status: superseded by 0010*

Mastery is Bayesian Knowledge Tracing over the evidence ledger, and unlocking a module follows from it, so what counts as a correct observation decides what the student may study. A submission's tests are run in the student's browser under Pyodide, which is also what shows the student their results and keeps the editor responsive without a server round trip. The ledger therefore records the counts the submission reports: tests passed, tests total, and whether all of them passed. The server trusts those numbers; it does not run the tests again before writing the row.

### Considered Options

- **Run the exercise's tests again on the server before writing evidence**: rejected for this sprint. The server already has a Python runner, but a second run doubles the work on every submission, makes a submission wait on it, and needs the two runners to agree on every exercise before a disagreement can be read as anything but a bug.
- **Write evidence only for submissions whose code the server has executed**: rejected, same cost, and it would make the ledger silent whenever the server runner is unavailable, which reads as "the student did nothing" rather than "we could not check".

### Consequences

A student who calls the turn endpoint directly can report passes they did not earn. Three such submissions on three exercises master a module, and because a module stays unlocked once mastered, the module after it opens for good. This is a demonstration product with seeded accounts and no assessment riding on mastery, so we accept it for sprint 1. The ledger makes it visible rather than hiding it: every submission is one append-only row with its attempt number and counts, so a fabricated run can be read back afterwards. Checking submissions server-side is the fix when mastery starts to count for anything.

## 0005. Unlocks are recorded once; mastered is computed against the current threshold

A module unlocks for a student when the one before it is first mastered, and that unlock is stored as a fact that is never undone. Whether a module is mastered right now is still computed from evidence against the course's current mastery threshold. We do this because the lecturer can now change the threshold: replaying all evidence against a raised threshold would lock modules a student had already opened, which breaks the rule that an unlocked module stays unlocked.

### Considered Options

- **Replay evidence against the current threshold for unlocks too** (what the code did while the threshold was a constant): rejected, it re-locks modules when the threshold rises.
- **Stamp each piece of evidence with the threshold in force and replay against those**: rejected. It is harder to explain, and it makes a module's mastered state depend on the history of threshold changes rather than on the threshold the lecturer set.

### Consequences

Raising the threshold can turn a mastered module back to open, but never closed. Lowering it can unlock the next module on the student's next request.

## 0008. Mastery is stored, and recomputed whenever anything it depends on changes

Mastery used to be computed from the whole evidence ledger on every request and never kept. We now store each student's mastery per module in the database, and every reader uses that stored copy: the course roadmap, unlocking, the decision log snapshot, and the teacher agent's `get_student_mastery` tool. We do this so the teacher agent can look mastery up as a tool, against the same number the student sees, rather than receive a value recomputed into its prompt each turn. The stored copy is still derived from evidence alone (ADR 0002) and is never written by anything else.

A stored copy is only right while it is recomputed on every change to its inputs, not just on the student's own work. It is recomputed when:

- the student records new evidence (a submission or a quiz answer), for that student;
- a lecturer publishes a course spec, for every enrolled student, because modules, exercises and questions may have changed;
- a lecturer changes the mastery threshold, for every enrolled student, because whether a module is mastered is judged against the current threshold (ADR 0005).

If a stored row is missing, it is recomputed from evidence and saved before it is read.

### Considered Options

- **Keep computing on every request**: rejected. It works, but the tool would be returning the prompt's number by another route, and there is no single stored value that the roadmap, the VerifyShield and the agent are all seen to share.
- **Recompute only on the student's own evidence**: rejected. A publish or a threshold change would leave every student's stored mastery stale until they next submitted, and the roadmap would show a mastered state the current threshold does not support.

### Consequences

Publishing a course spec or changing the threshold now does work proportional to the number of enrolled students. Unlocks stay as ADR 0005 records them: a recompute can turn a mastered module back to open, never closed.

## 0012. The study suggestion is chosen by fixed rules over the activity log, not by the language model

*status: accepted*

The activity log records how a student studies: pasting, running, leaving a module, switching layout. Nothing read it. The student now gets one study suggestion drawn from it, and fixed rules in code choose the situation and the step: the same log and the same dismissals always give the same step, and the only thing stored is what the student dismissed.

The log is not evidence (ADR 0002 and ADR 0010 stand: only the sandbox result of a submission is). Letting the language model decide from it would make a student-visible step depend on a free-text judgement we cannot reproduce or test, and would let a prompt-injected message steer the dialog. A step that tells a student where to go must be explainable by the rows that caused it, which a rule can show and a model cannot.

### Considered Options

- **The Teacher proposes the suggestion as a move**: rejected. It would cost a proposing turn, vary between identical logs, and need its own VerifyShield rule to stay inside the unlocked modules. The Teacher instead keeps teaching, is told the current step, and the VerifyShield holds `advance_to_module` to it.
- **Store the suggestion**: rejected. A stored suggestion goes stale as the log grows. Only dismissals are stored, as a step identity and the log row its episode was anchored on.
- **Count the log as evidence**: rejected. The suggestion changes no mastery, unlock or roadmap, and a dismissal writes no evidence row.

### Consequences

The twelve situations and their priority live in `web/server/study-suggestion/`; changing one is a code change with a test through the turn handler. A step's sentence is shown to the student and given to the Teacher word for word. A course preview, and a lecturer or administrator surface, show none.

## 0015. A mistake is a mistake, and the misconception library is retired

*status: accepted*

Weakness was counted by misconception id. A wrong quiz answer on a choice that named no misconception did not count. A failed Submission that no static check caught did not count either. The library behind those ids was one misconception per module and six text checks in the whole course. Lecturers found it hard to write, and the checks judged code by its shape, not by its tests.

Every failure now counts as one Mistake for its module: a failed Run, a failed Submission, or a wrong Quiz answer. A later pass on the same exercise, or a right answer to the same question, resolves it. A module with two or more unresolved Mistakes is a Weak spot (ADR 0014 covers the Co-learner records that describe a Mistake without adding to the count). The course spec drops `misconceptionResponses`, `codeMisconception` and `quiz.misconceptions`. Instead, a lecturer may write `feedback` on each test and `choiceFeedback` on each quiz choice. The Teacher explains a Mistake with `explain_mistake`. The VerifyShield's `MISTAKE_SHOWN` rule allows that move only when the turn carries a failed test or a wrong Quiz answer. The static code checks and the submission's `findings` are removed. Mastery still comes only from sandbox evidence (ADR 0002, ADR 0008).

### Transition

- **Course specs.** A spec a lecturer imports or saves is refused if it still has a retired field. The error names the module, or the quiz question, and says what to write instead. A spec already stored is migrated when it is read; this covers the published spec, a draft and the spec the course store serves to students. On a wrong choice that named a misconception, the misconception's response becomes that choice's feedback, unless the lecturer already wrote feedback for it. The static checks are dropped. Export, draft, preview and publish all hand back the migrated spec. So what a lecturer exports imports again, and publishing a stored draft writes it in the current shape.
- **Submissions.** The `findings` column stays in the table with its default, so old rows keep what they held. The server no longer writes it or reads it.
- **Learning plans.** A stored step of kind `misconception` is left out when the plan is read, and each remaining step is read once. The current step is counted over the steps that remain. The old step is not read as a review step: it did not review the module's unresolved Mistakes, so a Weak spot still asks for a revision that does. A stored revision whose steps were all retired is not a plan in force. Start does nothing on it, and opening the module proposes a new plan as the next revision. A stored `misconception` trigger stays as text in the plan's history, but agreeing to a plan does not copy it into the new revision. No new plan can propose a misconception step.
- **Decisions.** A decision's learning pattern snapshot that lists `misconceptionSightings` is still read. That list is ignored, and the rest of the snapshot is unchanged.

### Considered options

- **Rewrite stored specs with a SQL migration.** This would also change the course history and the drafts, and the JSON transformation would live in SQL beside the TypeScript parser. The migration on read is one function, tested with the parser. It runs wherever a stored spec enters the server.
- **Keep the static checks beside the tests.** A requirement that matters, such as "use a loop", is better as a test. A test is evidence the student can see; a text pattern is not.
- **Keep `misconception` as a readable but unproposable plan step kind.** This would keep a second step kind with its own done rule alive only for old rows.
- **Read a stored misconception step as the review step.** That would mark a review as done when the module is not a Weak spot, and hide the `repeated_mistakes` trigger when it is, though the plan never reviewed anything. Two such steps would also become the same step twice.

### Consequences

The learning pattern no longer reports misconception sightings, and the staff review no longer shows them. The Teacher's prompt shows the lecturer's feedback on the failed test or the chosen wrong answer, not a misconception library. A course spec file from before this change must be exported again from the app, or edited by hand, before it can be imported.

## 0018. A mistake never lowers mastery

*status: accepted*

Under plain Bayesian Knowledge Tracing a wrong quiz answer or a failed submission lowers the module's mastery. A student who has just passed three exercises and then misses one question drops from 0.958 to 0.763, below the threshold, and sees their progress go backwards for a mistake made while learning. The roadmap reads that as being set back, which discourages trying.

The estimate now keeps the BKT update but never moves down: after each observation mastery is the larger of the old value and the BKT result. A correct answer still raises it as before. A mistake can only hold it where it is, or raise it slightly through the learning step when that outweighs the evidence.

### Considered Options

- **Keep plain BKT**: rejected for the reason above.
- **Skip wrong answers entirely**: rejected. The learning step after a mistake is part of the model, and a mistake still counts as a weak-spot signal in the learning pattern.
- **Lower slip and guess instead**: rejected. It shrinks the drop but does not remove it.

### Consequences

Mastery is monotonic per module, so `everMastered` and the current mastered state agree unless the lecturer raises the threshold or the parameters change. Mistakes still feed the learning pattern (weak spots, plan triggers) and the Co-learner, which is where they now count. Stored mastery must be recomputed with `scripts/recalculate-mastery.ts` for the new numbers to show for existing students.

## 0019. A wrong quiz answer can be retried, and the retry counts for mastery

*status: accepted; amends: 0018*

Only the first answer to a quiz question used to count. A student who answered wrongly could practise the question, but getting it right changed nothing in their mastery, and the correct choice and explanation were shown straight after the wrong answer, so the practice tested nothing.

Now a student who answers a question wrongly may try it again until they choose the right choice, and each try is evidence: the first answer and every retry are observations, until the first right one, after which the question takes no more, as an exercise stops at its first pass. Since ADR 0018 a wrong retry can never lower mastery, so retrying is never a risk. While the question is still unanswered right, the student sees only that their choice is wrong and the lecturer's feedback on that choice; the correct choice and the explanation appear once they choose it.

### Considered Options

- **Keep the first answer only**: rejected. Correcting a misunderstanding is exactly what mastery should notice.
- **Count retries but keep revealing the answer**: rejected. A retry with the answer on screen is not evidence.
- **Count every answer, also after the right one**: rejected. Clicking the right answer again would raise mastery without limit.

### Consequences

Retries go to a new append-only table, `quiz_retries`, written once per client event id and holding at most one right retry per question; `quiz_answers` keeps the first answer unchanged. The evidence store merges both by time. A right retry also finishes a quiz step of the learning plan. The activity log still records each retry for the learning pattern, which already cleared a weak spot on a right retry. The migration must be applied before this code is deployed, and stored mastery recomputed with `scripts/recalculate-mastery.ts`.
