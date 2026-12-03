---
status: accepted
amends: [0020]
---

# Agentic research is bounded and hands on only assessed evidence

Spec 07 lets the Teacher research until its evidence is good enough, instead of one search and at
most two rewrites. A free loop would let a model pick its own tools, course scope and duration, and
would hand unassessed text to the Teacher. The approved behavior keeps the server in charge of
scope and permission and makes the model's only freedom an assessment of evidence already read.

## Decision

- After the first authorized search, an assessor decides from the evidence whether coverage is
  sufficient, conflicting, partial or insufficient, and whether to finish, search again with
  evidence-dependent queries, or read the public materials of an allowed module. A sufficient
  result stops as standard research; the route becomes agentic only when the loop continues.
- Only passages actually shown and module contents actually read may support the answer. Invented
  ids, unauthorized module reads and non-assessment actions are refused as `invalid`, and the run
  hands nothing on.
- Conflicting passages are removed from support. An `insufficient`, `partial` or `conflicting`
  result hands nothing on, so the Teacher states uncertainty and no reading card or passage-grounded
  plan finding is built from it.
- The hard ceilings are three evidence rounds, four queries, eight tool calls, three assessments
  and a ten-second phase deadline. A server override can reduce these values but never raise them.
  Each assessment may request at most 512 output tokens, with the research abort signal and no
  provider retries.
- The trace is the contract: `ResearchTrace` in `web/shared/research.ts` and the assessment schema
  in `web/server/agents/adaptive-research.ts` carry route, stop reason, coverage, failure stage,
  counters and action steps, never private reasoning or source text. Pinned tests and the
  comparison baseline fail if their shape or behavior changes. This trace rides on Teacher output
  contract version 2
  ([ADR 0023](0023-the-teachers-reply-is-checked-whole-before-release.md)) and leaves the Learning
  context v2 shape unchanged; the assessment schema, not the prompt, is the pinned contract.
- The capability is off by default. The turn enables it only when server configuration
  `agenticResearch` is `on`, `true` or `1`; browser input cannot enable it. Rollback is setting the
  flag off, which restores standard research on the next server start.

## Evidence for the defaults

`web/benchmark/research/compare.ts` runs five scripted question classes through standard and
agentic research and retains `baseline.json`. Its reduced-limit sweep shows that simple and
conflicting questions settle in one assessment, while multi-part, prerequisite-gap and
insufficient-evidence questions need more than one round, query or tool: with one of each, all
three stop on `budget` instead of reaching their expected outcome. The defaults therefore cover
every class with headroom, and no relaxation is proposed.

## Considered Options

- **A fixed rewrite chain**: rejected. It is not evidence-dependent and cannot stop early when the
  first search is already sufficient.
- **An open research loop with model-chosen tools**: rejected. It would move course scope,
  authorization and duration out of the server's hands.
- **Handing on partial evidence with a warning**: rejected. The Teacher cannot ground a reading
  card or a plan finding on unassessed or contradictory support.
- **Raising the ceilings for slower providers**: rejected without evidence. The deadline is a
  phase budget, not a model-speed target, and a timeout already stops cleanly.

## Consequences

The scripted comparison proves the workflow, its guards and its budgets. It calls no model, so
real-model relevance judgment, teaching quality and token cost remain unmeasured; that limitation
is stated in the report and must be reported at roll-up. A real-model comparison can reuse the
same fixtures and report shape without changing the contract.
