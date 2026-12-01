---
status: accepted
---

# A mistake is a mistake, and the misconception library is retired

Weakness was counted by misconception id. A wrong quiz answer on a choice that named no misconception did not count. A failed Submission that no static check caught did not count either. The library behind those ids was one misconception per module and six text checks in the whole course. Lecturers found it hard to write, and the checks judged code by its shape, not by its tests.

Every failure now counts as one Mistake for its module: a failed Run, a failed Submission, or a wrong Quiz answer. A later pass on the same exercise, or a right answer to the same question, resolves it. A module with two or more unresolved Mistakes is a Weak spot (ADR 0014 covers the Co-learner records that describe a Mistake without adding to the count). The course spec drops `misconceptionResponses`, `codeMisconception` and `quiz.misconceptions`. Instead, a lecturer may write `feedback` on each test and `choiceFeedback` on each quiz choice. The Teacher explains a Mistake with `explain_mistake`. The VerifyShield's `MISTAKE_SHOWN` rule allows that move only when the turn carries a failed test or a wrong Quiz answer. The static code checks and the submission's `findings` are removed. Mastery still comes only from sandbox evidence (ADR 0002, ADR 0008).

## Transition

- **Course specs.** A spec a lecturer imports or saves is refused if it still has a retired field. The error names the module, or the quiz question, and says what to write instead. A spec already stored is migrated when it is read; this covers the published spec, a draft and the spec the course store serves to students. On a wrong choice that named a misconception, the misconception's response becomes that choice's feedback, unless the lecturer already wrote feedback for it. The static checks are dropped. Export, draft, preview and publish all hand back the migrated spec. So what a lecturer exports imports again, and publishing a stored draft writes it in the current shape.
- **Submissions.** The `findings` column stays in the table with its default, so old rows keep what they held. The server no longer writes it or reads it.
- **Learning plans.** A stored step of kind `misconception` is left out when the plan is read, and each remaining step is read once. The current step is counted over the steps that remain. The old step is not read as a review step: it did not review the module's unresolved Mistakes, so a Weak spot still asks for a revision that does. A stored revision whose steps were all retired is not a plan in force. Start does nothing on it, and opening the module proposes a new plan as the next revision. A stored `misconception` trigger stays as text in the plan's history, but agreeing to a plan does not copy it into the new revision. No new plan can propose a misconception step.
- **Decisions.** A decision's learning pattern snapshot that lists `misconceptionSightings` is still read. That list is ignored, and the rest of the snapshot is unchanged.

## Considered options

- **Rewrite stored specs with a SQL migration.** This would also change the course history and the drafts, and the JSON transformation would live in SQL beside the TypeScript parser. The migration on read is one function, tested with the parser. It runs wherever a stored spec enters the server.
- **Keep the static checks beside the tests.** A requirement that matters, such as "use a loop", is better as a test. A test is evidence the student can see; a text pattern is not.
- **Keep `misconception` as a readable but unproposable plan step kind.** This would keep a second step kind with its own done rule alive only for old rows.
- **Read a stored misconception step as the review step.** That would mark a review as done when the module is not a Weak spot, and hide the `repeated_mistakes` trigger when it is, though the plan never reviewed anything. Two such steps would also become the same step twice.

## Consequences

The learning pattern no longer reports misconception sightings, and the staff review no longer shows them. The Teacher's prompt shows the lecturer's feedback on the failed test or the chosen wrong answer, not a misconception library. A course spec file from before this change must be exported again from the app, or edited by hand, before it can be imported.
