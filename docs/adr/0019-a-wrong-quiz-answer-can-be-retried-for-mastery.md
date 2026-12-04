---
status: accepted
amends: 0018
---

# A wrong quiz answer can be retried, and the retry counts for mastery

Only the first answer to a quiz question used to count. A student who answered wrongly could practise the question, but getting it right changed nothing in their mastery, and the correct choice and explanation were shown straight after the wrong answer, so the practice tested nothing.

Now a student who answers a question wrongly may try it again until they choose the right choice, and each try is evidence: the first answer and every retry are observations, until the first right one, after which the question takes no more, as an exercise stops at its first pass. Since ADR 0018 a wrong retry can never lower mastery, so retrying is never a risk. While the question is still unanswered right, the student sees only that their choice is wrong and the lecturer's feedback on that choice; the correct choice and the explanation appear once they choose it.

## Considered Options

- **Keep the first answer only**: rejected. Correcting a misunderstanding is exactly what mastery should notice.
- **Count retries but keep revealing the answer**: rejected. A retry with the answer on screen is not evidence.
- **Count every answer, also after the right one**: rejected. Clicking the right answer again would raise mastery without limit.

## Consequences

Retries go to a new append-only table, `quiz_retries`, written once per client event id and holding at most one right retry per question; `quiz_answers` keeps the first answer unchanged. The evidence store merges both by time. A right retry also finishes a quiz step of the learning plan. The activity log still records each retry for the learning pattern, which already cleared a weak spot on a right retry. The migration must be applied before this code is deployed, and stored mastery recomputed with `scripts/recalculate-mastery.ts`.
