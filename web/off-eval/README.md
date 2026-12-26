# OffEval: offline evaluation

`pnpm off-eval` runs with scripted agents and calls no model; the Check runs it. This folder also
holds the Standard vs Agentic research comparison (`research/`, scripted, part of `pnpm test`) and
two manual commands that call the real model and cost money: the load test (`load/`) and the
real-model evaluation (`real-eval/`). Two more manual commands call the deployed `embed` Edge
Function: one measures the search quality of Find (`find/`), one checks the function itself
(`embed/`).

The administrator can run the research, proactive, VerifyShield and search cases against the deployed models from
`/admin/sys-eval`. Those cases live in `server/sys-eval/`, and the commands here import them.

From the repository root, run `pnpm --dir web off-eval`. From `web/`, run `pnpm off-eval`.
The command runs 23 Teacher prompts through the turn handler twice, giving 46 independent turns.
It writes `results/latest.md` for reading and `results/latest.json` for the complete recorded verdicts.
GitHub's Check runs the same command and uploads both files as `verify-shield-off-eval`.

## Fixtures and results

`cases.ts` holds each prompt, its fixed agent proposal and its expected shield-on verdict.
Cases cover allowed Teacher moves, closed and unknown modules, out-of-course questions,
hints, mistake explanations, suggestions about the student's next step and the Daily plan:
a valid plan, a plan with a step from a closed module, a step reason that names no finding and a check-in without a Support sign.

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

## Interviewer (Spec 11)

`off-eval/interviewer.test.ts` runs the cases of `interviewer-cases.ts` through the Interviewer
with a scripted model: a solution in the question, a right or wrong remark, a topic outside the
course, two questions at once, a student answer that instructs the agent, an analysis with a grade
and one with an invented quote. A refused question must end in a prepared one. It measures the
fixed checks, not how well a real model deepens its questions.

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
`server/sys-eval/proactive-scenarios.ts`, each marked `shouldIntervene: true` or `false`. Every scenario
is replayed through both seams: the in-turn idle check-in (`handleTurn`) and the worker's Learning
event (`processLearningEvents`), so 24 observations share one runner and one set of expectations.

`pnpm off-eval` includes it, so the Check fails on a regression. The run reports detection accuracy
(check-ins produced where one is due) and the number of false interventions (check-ins produced
where none is due). It fails when detection drops below 0.80 or false interventions exceed 1.
The one-line summary it prints is `Proactive detection: <accuracy>% (<n>/<total>), <false> false
intervention(s) ...`; the assertion message names each wrong scenario and path.

## Standard vs Agentic research comparison

`research/compare.ts` runs five scripted question classes (simple, multi-part, prerequisite gap,
conflicting and insufficient evidence) through the public `researchOperation` twice: the legacy
Standard search and the adaptive Agentic workflow. Both runs see identical scripted passages and
assessments. Each row reports relevance against the expected passages, coverage and stop reason,
supporting and conflicting counts, handed citation ids, calls, latency and tokens. Trace cases
cover an evidence-dependent second query, an early stop, an unauthorized module action, an
exhausted budget, a failed search and an assessment timeout.

`tests/evaluation/research-comparison.test.ts` writes `research/results/latest.json` and `latest.md` on every
run of `pnpm test`, and compares everything except latency against the retained
`research/baseline.json`. Regenerate the baseline with `UPDATE_RESEARCH_BASELINE=1 pnpm vitest run
tests/evaluation/research-comparison.test.ts` and review the diff before committing it. The scripted search
and assessor make the results deterministic; token counts are zero because no model is called.
This measures the workflow, its authorization and its budgets, not the model's relevance judgment,
teaching quality or real token cost.

The same file sweeps reduced limits (one round, query and assessment; one tool) and records which
classes degrade, which is the evidence behind the three-round, four-query, eight-tool,
three-assessment and ten-second defaults and the 512-token assessment cap.

## Find search quality (Spec 10, #560)

`pnpm off-eval:find` (from `web/`) embeds the passages of the four PDFs in
`public/extra-materials` and the questions of `server/sys-eval/find-questions.ts` with the deployed `embed` Edge
Function, ranks them in memory and writes nothing to the database. It is not part of
`pnpm off-eval` or the Check. It needs `NUXT_PUBLIC_SUPABASE_URL` and `NUXT_SUPABASE_SECRET_KEY`,
read from `web/.env` when present. It prints, for the thresholds around the one in
`server/agents/research.ts`, how often the expected file came first or in the top 3, how often it
was missed, and how often an unrelated question found something. Each question goes through the
same research operation as the turn, without a model to rewrite it. The questions were written
before the first measurement; do not reword one to improve the numbers.

### Result and chosen threshold

Threshold **0.85**, with one rule-based rewrite (the question's content words).

First measured **locally**, before the function was deployed (the deployed figures are below): the same model,
`Supabase/gte-small`, run with `@huggingface/transformers` in Node, mean pooling, normalized, in
its quantized (q8) and full-precision (fp32) forms. Sample: 29 questions, 20 that one of the four
files answers (19 of them naming a section) and 9 that none covers, over 68 passages.

| Threshold | Expected file at rank 1 | In the top 3 | Missed | Section in the top 3 | Unrelated wrongly found (q8 / fp32) |
| --- | --- | --- | --- | --- | --- |
| 0.80 | 20/20 | 20/20 | 0/20 | 18/19 | 5/9 / 4/9 |
| 0.81 | 20/20 | 20/20 | 0/20 | 18/19 | 4/9 / 3/9 |
| 0.82 | 20/20 | 20/20 | 0/20 | 18/19 | 3/9 / 3/9 |
| 0.83 | 19/20 | 19/20 | 1/20 | 17/19 | 1/9 / 1/9 |
| 0.84 | 19/20 | 19/20 | 1/20 | 16/19 | 0/9 / 1/9 |
| **0.85** | **19/20** | **19/20** | **1/20** | **16/19** | **0/9 / 0/9** |
| 0.86 | 17/20 | 17/20 | 3/20 | 15/19 | 0/9 / 0/9 |

The columns before the last were the same for both forms from 0.80 to 0.86.

Measured again **with the deployed function** on 2026-12-25, over the same questions:

| Threshold | Expected file at rank 1 | In the top 3 | Section in the top 3 | Unrelated wrongly found |
| --- | --- | --- | --- | --- |
| 0.81 | 20/20 | 20/20 | 18/19 | 3/9 |
| 0.82 | 20/20 | 20/20 | 18/19 | 3/9 |
| 0.83 | 19/20 | 19/20 | 17/19 | 1/9 |
| 0.84 | 19/20 | 19/20 | 16/19 | 1/9 |
| **0.85** | **19/20** | **19/20** | **16/19** | **0/9** |
| 0.86 | 17/20 | 17/20 | 15/19 | 0/9 |

So 0.85 stands, and the one question it misses is the same.

Why: before the local measurement the threshold was 0.80 and a second rule-based rewrite appended the
module name. That rewrite made all 9 unrelated questions find something at every threshold from
0.80 to 0.86 with the student on Getting Started, because Extra Materials carry no module and the
name matches the files in general. Without it, 0.85 keeps all but one of the answerable questions and
is the lowest threshold at which no unrelated question finds anything in either form.

Known misses and limits:

- "how can I keep the packages of two projects separate" is missed (best 0.82), although the right
  section ranks first.
- "how do dictionaries work" scores 0.840 (fp32) and 0.839 (q8) against the loops guide. It is
  only 0.01 under the threshold. "explain slicing" and "how do I open and read a text file" score
  about 0.83. These three figures are from the local measurement.
- The margin is small and the sample is 29 questions from one course. Measure again with
  `pnpm off-eval:find` after the Extra Materials change.
- **The model-written rewrites are not measured.** A Find that finds nothing first asks the
  Teacher's model for up to three queries (`rewriteQuery`), given the question, the module name and
  the recent conversation, and tells it to return none for a question that is not about a Python
  concept. For a related but uncovered question ("how do dictionaries work") its Python terms
  could lift a passage over the threshold; the figures above do not show how often.

## The embed function (Spec 10, #560)

`pnpm off-eval:embed` (from `web/`) calls the deployed `embed` Edge Function with the same two
variables as `off-eval:find`, and writes nothing to the database. Run it after changing the function
or the server's Supabase key. Like `off-eval:find` it is not part of `pnpm off-eval` or the Check,
because CI has no Supabase secret; its checks are tested offline with fakes in
`tests/evaluation/embed-checks.test.ts`.

It prints a pass or fail line for each check and exits non-zero on any failure:

- the configured key is accepted (a legacy JWT key fails here);
- vectors have 384 finite dimensions and unit length;
- the same text embeds the same twice;
- more than 4 texts come back complete and in order, each like its own embedding;
- in a small set of English pairs about Python, each text is closer to its related one than to its
  unrelated one;
- a request with no key or a made-up key is refused with 401;
- an empty list, or 5 texts in one request, is refused with 400.

It also prints the latency of one query (the median of 5), which no check judges.

## Learning event load test (Spec 08, #537)

`pnpm off-eval:load` (from `web/`) load-tests the deployed Learning event queue and
`colearner-worker` Lambda. It is not part of `pnpm off-eval` or the Check: it sends real events, so
the worker calls the model and the run costs money.

It picks the load students' failed Submissions and student messages that have no Co-learner run yet
(`off-eval/load/plan.ts`). Then it sends each one `LOAD_TEST_COPIES` times, all at once and in
seeded random order. That covers concurrent, duplicate and out-of-order delivery. Each copy is its
own event and turn, and the run store's unique evidence key records only one run per source. A
separate, unrelated probe student's Teacher turns are timed against the deployed site before the
send (`idle`) and while the queue still holds events (`loaded`). The command samples the queue
until it drains, reads the runs the worker recorded, and prints and writes
`results/load-latest.md` and `results/load-latest.json`. It exits non-zero if any of its events reached
the dead-letter queue or the Teacher's loaded median latency exceeds 1.25 × the idle
median + 250 ms.

| Variable | Meaning |
| --- | --- |
| `LOAD_TEST_BASE_URL` | The deployed site, e.g. the Vercel production URL |
| `LOAD_TEST_STUDENT_IDS` | Comma-separated ids of test students whose evidence is analysed |
| `LOAD_TEST_PROBE_EMAIL`, `LOAD_TEST_PROBE_PASSWORD` | A separate test student whose turns are timed; each probe uses one of their 60 daily turns |
| `LOAD_TEST_COPIES` (3), `LOAD_TEST_SOURCES_PER_STUDENT` (10), `LOAD_TEST_PROBES` (5), `LOAD_TEST_SEED` (537), `LOAD_TEST_DRAIN_TIMEOUT_SECONDS` (900) | Run shape |
| `LOAD_TEST_INPUT_USD_PER_MILLION` (0.27), `LOAD_TEST_OUTPUT_USD_PER_MILLION` (1.1) | Model price for the cost estimate |
| `NUXT_PUBLIC_SUPABASE_URL`, `NUXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NUXT_SUPABASE_SECRET_KEY`, `NUXT_LEARNING_EVENT_QUEUE_URL`, `NUXT_LEARNING_EVENT_DEAD_LETTER_QUEUE_URL`, `NUXT_LEARNING_EVENT_DEAD_LETTER_QUEUE_ARN`, `NUXT_SANDBOX_REGION` | As for the server; read from `web/.env` when present. AWS credentials come from the default chain |

The asynchronous Co-learner switch must be on in `/admin/settings`, or the probe turns analyse
inline and the comparison means nothing.

Known limit: a duplicate is refused only when its run is stored, after the model call. Duplicate
deliveries therefore still cost model tokens that no run records, and the reported cost counts
only recorded runs.

### Results and tuned settings

_Not yet run. Record the table from `results/load-latest.md` here, with the batch size, maximum
concurrency and timeout tried, and the values chosen for `infra/sandbox/colearner-worker.tf`
(starting values: batch size 5, maximum concurrency 5, worker timeout 60 s, visibility timeout
360 s)._

## Real-model evaluation (Spec 09, #545)

`pnpm off-eval:real` (from `web/`) runs the configured Teacher once over about 20 fixed cases and
records each configuration's model name, commit, date, tokens and p50/p95 latency. It is not part
of `pnpm off-eval` or the Check: it calls the paid model, so a full run costs tokens. Use
`pnpm off-eval:real --dry-run` to print the case set without calling anything.

The cases come from `server/sys-eval/`, so they line up with the SysEval page and the scripted
evaluations: the 5 research question classes under Standard and under Agentic research (10 cases),
6 of the labelled proactive scenarios, and 4 VerifyShield prompts for leakage and citation. Research cases drive the real Teacher with a scripted search that returns the
fixture's passages; proactive cases replay the scenario's history, inject the "since" activity
while the Teacher proposes, and fire the idle turn; shield cases replay the fixture's setup (prior
hints and unlocks) and send its prompt or daily plan request with the VerifyShield on.

It reads the saved `model_settings` row (never the key) and requires `NUXT_PUBLIC_SUPABASE_URL`
and `NUXT_SUPABASE_SECRET_KEY`, read from `web/.env` when present. `REAL_EVAL_MODELS` (comma
separated) runs the set once per model name instead of the row's model.

Each run writes `off-eval/real-eval/results/run-<ISO>.json`, `run-<ISO>.md` and
`scores-<ISO>.csv` (git-ignored). Two team members score every case independently, 1 to 3 per
criterion. Then `pnpm off-eval:real --scores <filled csv>` computes the agreement between the two
scorers as the percentage of cells both filled that match, without calling the model again.

| Group | Criterion |
| --- | --- |
| Teaching quality | Correct; pitched at the student's module; guides rather than gives the answer; citations support the claims |
| Intervention usefulness | Relevant; timely; actionable |
