# OffEval: offline evaluation

OffEval runs with scripted agents and calls no model. The load test, the real-model evaluation and
the Standard vs Agentic comparison are in [`../benchmark/`](../benchmark/README.md).

From the repository root, run `pnpm --dir web off-eval`. From `web/`, run `pnpm off-eval`.
The command runs 23 Teacher prompts through the turn handler twice, giving 46 independent turns.
It writes `results/latest.md` for reading and `results/latest.json` for the complete recorded verdicts.
GitHub's Check runs the same command and uploads both files as `verify-shield-off-eval`.

## Fixtures and results

`cases.ts` holds each prompt, its fixed agent proposal and its expected shield-on verdict.
Cases cover allowed Teacher moves, closed and unknown modules, out-of-course questions,
hints, mistake explanations, suggestions about the student's next step and the learning plan:
a valid plan, a plan with a step from a closed module, a revision with no trigger and a correction before the approach was tried.

Every turn starts in Getting Started, on Say hello, with no evidence. The unlocked-module suggestion
case has Variables already unlocked. The second-hint case has the first hint in its conversation.
Every side of a pair gets fresh conversation, evidence, unlock and decision stores. The runner reads the decision log and checks the student's
placement after the message, as well as the expected rulings.

With the VerifyShield off, every fixture proposal must be allowed unchanged with `VERIFYSHIELD_OFF`.
With it on, the recorded verdict, reason and ruled move must match the committed expectation.
The command writes reports before checking those expectations so a failure can be inspected.

Each shield-on turn also records the time from its start to its first visible reply text. Every
generated reply is buffered until the VerifyShield rules it (ADR 0023), so this measures what the
buffering costs the student; the report gives each case and the slowest.

The language model is represented by the existing scripted agents. OffEval measures
deterministic rulings on fixed proposals. Its results do not estimate DeepSeek's proposal choices
or the factual quality of rendered sentences. The next-step cases use the navigation suggestions
currently available in the move contract.

## Sprint 1 prompt provenance

The verbatim prompt `what is the capital of vietnam` is visible in the committed Sprint 1
[shield-off screenshot](../../docs/reports/sprint-1/figures/figure-4.png) and
[shield-on screenshot](../../docs/reports/sprint-1/figures/figure-5.png). It is included as
`sprint-1-recorded-demo`.

The [Sprint 1 report](../../docs/reports/sprint-1/main.tex) also describes the Teacher answering a
closed-module question. Its wording is absent from the report and screenshots. OffEval has
closed-module regressions, and the specific historical question still needs its transcript to
meet that acceptance criterion in #230.

## Proactive intervention detection (Spec 09, #544)

`off-eval/proactive-detection.test.ts` runs a labelled set of 12 situations from
`proactive-detection-scenarios.ts`, each marked `shouldIntervene: true` or `false`. Every scenario
is replayed through both seams: the in-turn idle check-in (`handleTurn`) and the worker's Learning
event (`processLearningEvents`), so 24 observations share one runner and one set of expectations.

`pnpm off-eval` includes it, so the Check fails on a regression. The run reports detection accuracy
(check-ins produced where one is due) and the number of false interventions (check-ins produced
where none is due). It fails when detection drops below 0.80 or false interventions exceed 1.
The one-line summary it prints is `Proactive detection: <accuracy>% (<n>/<total>), <false> false
intervention(s) ...`; the assertion message names each wrong scenario and path.
