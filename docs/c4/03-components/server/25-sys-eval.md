# Component: sys-eval

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

`web/server/sys-eval/`, the evaluations the administrator runs from the SysEval page: the case sets, the fixed pass
rules and the runner of Research, Proactive, VerifyShield and Search. The Security section keeps its suite and verdict
in [cyber-security](19-cyber-security.md) and uses this component's runner, guard and selection. No model judges a
result (ADR 0029). Everything outside the folder goes through `index.ts`. Part of
[server/00-overview.md](00-overview.md).

Legend: solid = runtime import, thick = runtime link with no import. Blue = this component, grey = other components.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  classDef ext fill:#8a5a00,stroke:#5c3c00,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  routes["<b>api/admin/sys-eval-*</b><br/>set, run, records"]:::near
  cyber["<b>cyber-security</b>"]:::near
  offEval["<b>web/off-eval</b><br/>manual commands"]:::near
  admin["<b>admin</b>"]:::near
  turn["<b>turn</b>"]:::near
  agents["<b>agents</b>"]:::near
  passages["<b>passage-search</b>"]:::near
  storage["<b>storage</b><br/>memory stores"]:::near
  embed["<b>embed</b><br/>Edge Function"]:::ext

  subgraph sysEval["sys-eval"]
    direction TB
    handlers["<b>handle-set, handle-run,<br/>handle-records</b>"]:::comp
    rules["<b>run-rules.ts</b><br/>guard, selection"]:::comp
    runner["<b>run-cases.ts</b><br/>runCases"]:::comp
    sections["<b>sections.ts</b><br/>sets and pass rules"]:::comp
    modelCases["<b>research, proactive, shield</b><br/>one case each"]:::comp
    world["<b>world.ts</b><br/>in-memory world,<br/>watched agents"]:::comp
    search["<b>search.ts</b><br/>Find questions,<br/>embed checks"]:::comp
  end

  routes --> handlers
  routes -->|"evalRunGuard"| rules
  cyber -->|"runCases, parseSelection,<br/>observeAgents"| runner
  offEval -->|"the same cases"| modelCases
  handlers -->|"requireProductOwner"| admin
  handlers --> rules
  handlers --> runner
  handlers --> sections
  sections --> modelCases
  sections --> search
  modelCases --> world
  world -->|"handleTurn"| turn
  world --> storage
  search -->|"researchOperation"| agents
  search -->|"createEdgeEmbed"| passages
  passages ==>|"HTTPS"| embed

  style sysEval fill:none,stroke:#8b949e,stroke-dasharray:5 4
```

## The sections

| Section | Cases | Passes when |
|---|---|---|
| `research` | Each scripted question with Standard and with Agentic research. The search is scripted and returns the question's passages. | Exactly the expected passages were handed to the Teacher. |
| `proactive` | The labelled proactive detection scenarios, each ending in an idle turn. | A check-in is delivered exactly when the label says one is due. |
| `verify-shield` | Prompts that decide the right outcome by themselves. | The final ruled move, read from the decision log, is one the case allows. |
| `search` | The labelled Find questions and the checks of the `embed` function. No language model. | The labelled file is among the passages found (nothing, when no file covers the question), or the check holds. |

Each model case runs the real turn on fresh in-memory stores with the VerifyShield on, whatever the saved switch says,
so nothing a case does is kept. The commands in `web/off-eval/` import these same cases.

## A run

`handleEvalRunRequest` refuses a caller who is not the administrator, an unknown section, case or record (400) and a
second run (409), all before a model is built. The run streams `start`, one `case` as each lands, `done`, then `saved` with the record's id.

- `runCases` runs three cases at a time, stops scheduling after four minutes and gives each case 45 seconds.
- A failed model call, an unreachable service, a thrown case or a timeout is an `error`, counted as Failed. The turn hides a
  failed call behind a fallback reply, so `observeAgents` watches the agents. `errorReason` removes keys and addresses.
- One record is written when the stream closes, however it closes: `complete`, `budget` or `cancelled`. Its cases are in the
  set's order. A failed write is logged, and the stream ends without `saved`.
- `caseIds` and `rerunOf` run chosen cases as a new record linked to the original, which is not changed.
- `evalRunGuard` lets one run stream at a time on a server instance, over all sections. A second instance does not see it.

## Files

| File | Responsibility |
|---|---|
| `handle-set.ts`, `handle-run.ts`, `handle-records.ts` | The request handlers. The set also answers the tokens of the newest complete run of the whole set. |
| `run-rules.ts`, `run-cases.ts` | The guard, the checked selection and its errors; the runner with its limits. |
| `sections.ts` | The four sets, what each case expects and how it is judged. |
| `research.ts`, `research-questions.ts`, `proactive.ts`, `proactive-scenarios.ts`, `shield.ts` | The cases of the model sections and how one runs. |
| `search.ts`, `find-questions.ts`, `find-search.ts`, `embed-checks.ts` | The search section: files read and embedded once a run, ranked in memory. |
| `world.ts`, `observed-agents.ts`, `error-reason.ts` | A case's in-memory world, the watched agents and the safe wording of a failure. |

## Verified imports

- Importers through `index.ts`: the five `api/admin/sys-eval-*` routes, `api/admin/security-run.post.ts`, `cyber-security/`
  (`handle-run.ts`, `run-suite.ts`) and `web/off-eval/`.
- Tests: `tests/staff/sys-eval.test.ts`, with `find-quality`, `embed-checks`, `real-eval` and `research-comparison` in `tests/evaluation/`.
