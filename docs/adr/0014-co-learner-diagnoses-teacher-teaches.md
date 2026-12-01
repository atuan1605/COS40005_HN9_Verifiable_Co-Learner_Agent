---
status: accepted
---

# The Co-learner diagnoses and the Teacher teaches

The Co-learner is one structured model call after a sandbox-checked failed Submission. The turn sends the exercise statement, the student's code as data, failed checks and matching lecturer feedback. The call uses the shared configured model and has a five-second deadline. The stream reports tests, analysis and then the Teacher response. A successful Submission skips analysis.

VerifyShield checks the reference against the failed Submission read in the student's course and exercise. It accepts or trims up to three short observations and screens source snippets against the exercise's reference solution. Reference solutions stay on the server. Invalid, blocked or timed-out analysis leaves the Teacher with the verified checks and lecturer feedback. The Teacher chooses its own move. The verified mistake rule and mastery still use the existing evidence described in ADR 0010 and ADR 0008.

## Considered options

- A separate conversational agent would add another student-facing voice and turn. This design uses the existing Teacher for all replies.
- Waiting for an asynchronous result would let the Teacher speak sooner. It would also make the first reply miss analysis for the work that just failed. A bounded synchronous call serves this path.
- Saving raw model input and output would ease debugging at the cost of retaining student code and unverified content. The run log keeps only checked analysis, outcome, timing and provider token counts when available.

## Consequences

The Co-learner and the Teacher share one proposing-turn allowance. Additional compute comes from a single bounded model call. The analysis run and its accepted Mistake records are appended atomically in PostgreSQL. The existing staff access and data-location decisions in ADR 0009, ADR 0011 and ADR 0013 still apply to any future review view. Test results and the first quiz grade remain the inputs for mastery. Analysis of Run, Quiz and chat evidence has separate delivery issues under #325.
