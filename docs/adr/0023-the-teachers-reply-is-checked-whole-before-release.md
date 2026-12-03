---
status: accepted
amends: [0014, 0020]
---

# The Teacher's reply is checked whole before release

Until now the VerifyShield ruled the Teacher's proposed move before the Teacher wrote, and the reply's words
streamed to the student as the model produced them. Nothing checked the words themselves, and a reading
suggestion was checked only after the reply had been shown and stored. Spec 03 asks for one final gate and
that no unverified generated text ever reaches the student.

Every generated Teacher text is now buffered on the server. The Teacher's **Response package**, its move,
its reply and any reading suggestion, goes to one VerifyShield entry point, which runs the move check, the
reading-suggestion check and one new deterministic rule, `solution_disclosure`. That rule reuses the
line and fragment screen the Mistake analysis check already applies, against the exercise's reference
solution and the correct option of the current Quiz question. Only an approved package is released and
stored; the student sees a "checking" stage, then the whole reply. A blocked package, or an exception in
the gate, is replaced by the existing fixed "could not answer" message, never regenerated, and the
blocked text is not kept. Fixed texts, such as the daily-limit notice, skip the gate.

The gate's checks join the Teacher decision's existing hashed `rule_checks`; no column and no hash changes.
The administrator's switch that turns the move check off leaves the disclosure rule and the fallback on.
A plan proposal stays a separate, later Teacher decision with its own ruling. The Co-learner's analysis check
is unchanged and is the Co-learner's internal validation, not the final gate.

## Considered Options

- **Keep streaming and flag a failed reply afterwards**: rejected. The student would already have read
  the text the gate refused.
- **Check sentence by sentence while streaming**: rejected. A solution can be split across sentences, and
  a per-sentence verdict cannot rule the reading suggestion with the reply.
- **A model-based claims check in the gate**: deferred. It adds a model call, a timeout and a failure mode to
  every turn; provisional wording stays a prompt rule (ADR 0021).
- **Hash the `brief`, `retrieval` and `research` payloads with a second versioned hash**: deferred; Spec 09
  records the gap as a known limitation.

## Consequences

Students wait for the whole reply instead of watching it stream; the benchmark records the time to the first
visible reply text. The Teacher's output contract becomes version 2, the Response package; the Learning
context does not change.

## Amendments

- **One migration after all.** The decision log needs no migration, but the Teacher run of a blocked
  package records its own outcome, `blocked`, so `20261203235000_teacher_run_blocked.sql` widens the
  `teacher_runs.outcome` check constraint. It is additive: rollback is a revert plus restoring the old
  constraint once no `blocked` row remains.
- **Redirects are fixed text.** A redirect's words come from the deterministic `redirectText` (or the fixed
  plan-request redirect), not from the model, so they are released without the gate like the other fixed texts.
- **A gate that throws is recorded.** If the gate raises while ruling the move or the package, the turn fails
  closed with the could-not-answer message, and the Teacher decision records verdict `block` with the rule
  check `{ ruleId: 'response_package', passed: false, reasonCode: 'GATE_FAILED' }`.
- **The current Quiz question is the open one.** It is the question answered on this turn, otherwise the
  module's first question the student has not yet solved. Its correct option is screened on every gated
  path, the module introduction and plain messages included, not only on a Quiz answer turn.
