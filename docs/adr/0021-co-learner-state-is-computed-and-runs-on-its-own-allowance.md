---
status: accepted
amends: [0020]
---

# The Co-learner's state is computed from the records and runs on its own allowance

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

## Considered Options

- **A stored snapshot per student, course and module with a version counter.** Rejected because it would be a
  second stored copy that must be rewritten on every course publish and threshold change, the drift risk
  ADR 0008 handles for mastery, with nothing in this spec reading it outside the turn. A stored cache keyed
  by the State version may come with asynchronous processing (Spec 08).
- **Keep Co-learner analysis gated by the Teacher's allowance.** Rejected because the Co-learner's state
  would then update only when the Teacher speaks.
- **Run Co-learner analysis without any limit.** Rejected because the allowance exists to bound model cost.

## Consequences

The Teacher prompt changes once, deliberately, to show Recurring mistakes and provenance; provisional items
are worded as possibilities, never as a diagnosis. The migrations are additive: a new allowance kind and a
State version on decisions. Old decisions and the hash chain are untouched. Setting the Co-learner limit to 0
restores the old behaviour when the Teacher does not propose. Intervention recommendations, and whether the
VerifyShield checks Teacher claims about Recurring mistakes, belong to Specs 06 and 03.
