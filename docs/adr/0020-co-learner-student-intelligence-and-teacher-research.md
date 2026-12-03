---
status: accepted
amends: [0014, 0016, 0017]
---

# The Co-learner owns student intelligence and the Teacher owns research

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

## Considered Options

- Keep the assembly inline in the turn handler. Rejected because ownership would remain a convention and
  student intelligence could only be tested with a Teacher and a turn handler.
- Invoke every Co-learner operation through one call on every turn. Rejected because analysis and brief
  construction have different triggers, and combining them would add calls and change latency.

## Consequences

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
