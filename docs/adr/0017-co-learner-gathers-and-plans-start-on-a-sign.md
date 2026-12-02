---
status: accepted
amends: 0014
---

# The Co-learner gathers and analyses for the Teacher, and a plan starts on a sign

ADR 0014 gave the Co-learner one job: diagnosing a verified failure. It now also stands between the student's records and the Teacher. When the student asks about a concept in an unlocked module, it decides whether the course's supplementary documents may help, searches them, judges the passages and hands the best ones to the Teacher, who answers and may add a reading suggestion that names one of them. Before the Teacher proposes or revises a learning plan, it writes a Planning brief: findings from the student's verified records in any unlocked module and from passages, each naming its source. Every plan step carries a reason that points to one of those findings. The VerifyShield refuses a reason or a reading suggestion with no such source. The Teacher is still the only voice the student hears.

Modules unlock in order, so a plan proposed the moment a module opens has nothing about this module to go on. The Teacher no longer proposes one then. A module gets its first plan on its first sign, which is a failed verified submission, a wrong quiz answer, or a concept question the Co-learner searched for. The student can also ask for one sooner. A module the student passes cleanly never gets a plan.

## Considered Options

- **The Co-learner also asks the student questions**, a question or two when a module opens: deferred. Students would hear two agents speaking, and ADR 0014 keeps one voice.
- **Every student message passes through the Co-learner first**: rejected. Each ordinary turn would add a model call.
- **Keep proposing the plan when a module opens**: rejected for the reason above.

## Consequences

The automatic `propose_plan` when a module opens is removed. Revisions, Start and the plan triggers stay as they are. A brief is written only before a first plan and before a revision, so ordinary turns gain no latency. Retrievals and briefs are Co-learner decisions in the decision log and show on the Agents page.
