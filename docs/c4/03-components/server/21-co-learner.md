# Component: co-learner

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

`web/server/co-learner/`, the Co-learner. It turns this turn's evidence into a checked Mistake analysis, checks a
chat message in the background after the reply, and builds the Planning brief. Everything outside the folder goes
through `index.ts`, so both analyses can be driven with no Teacher and no turn handler. Part of
[server/00-overview.md](00-overview.md).

Legend: solid = runtime import, dashed = type-only import. Blue = this component, grey = other components.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  handleTurn["<b>turn/handle-turn.ts</b>"]:::near
  configured["<b>agents/configured-agents.ts</b>"]:::near
  contexts["<b>agents/contexts.ts</b>"]:::near
  decide["<b>verify-shield/decide.ts</b>"]:::near
  shield["<b>verify-shield/index.ts</b>"]:::near
  agentsIndex["<b>agents/index.ts</b>"]:::near
  submissionStore["<b>storage/submission-store.ts</b>"]:::near
  runStore["<b>storage/mistake-analysis-store.ts</b>"]:::near
  lm["<b>language-model/index.ts</b>"]:::near

  subgraph coLearner["co-learner"]
    direction TB
    index["<b>index.ts</b><br/>the interface"]:::comp
    learner["<b>co-learner.ts</b><br/>createCoLearner"]:::comp
    analyse["<b>analyse.ts</b><br/>prepare, bounded model call,<br/>check, run log, decision"]:::comp
    request["<b>analysis-request.ts</b><br/>CoLearnerContext, AnalysisModel,<br/>analysisRequest"]:::comp
    brief["<b>planning-brief.ts</b><br/>Planning brief: findings<br/>and the records they rest on"]:::comp
    scope["<b>scope.ts</b><br/>CoLearnerScope"]:::comp
  end

  handleTurn -->|"planningBrief, planningBriefMove"| index
  configured -->|"createCoLearner, analysisRequest"| index
  index --> learner
  index --> analyse
  index --> request
  index --> brief
  index -.-> scope
  learner --> analyse
  configured -.->|"type: CoLearner"| index
  handleTurn -.->|"types: ActivityAnalysis, ChatAnalysis,<br/>CoLearner, PlanningBrief, BriefModule"| index
  contexts -.->|"type: PlanningBrief"| index
  analyse -->|"checkMistakeAnalysis"| shield
  analyse -->|"submissionCheckForResult"| agentsIndex
  request -->|"asData, dataRule"| agentsIndex
  analyse -.->|"types: SubmissionStore"| submissionStore
  analyse -.->|"types: MistakeAnalysisRun,<br/>MistakeAnalysisStore"| runStore
  analyse -.->|"types: ModelTokenUsage,<br/>StructuredModelResult"| lm
  decide -->|"briefPassageIds"| index

  style coLearner fill:none,stroke:#8b949e,stroke-dasharray:5 4
```

## Interface (`index.ts`)

| Export | Kind | What it is for |
|---|---|---|
| `createCoLearner({ analyse, analysisRuns, submissions? })` | function | Builds the component. `analyse` is the model call, `analysisRuns` the run log, `submissions` the store the Submission evidence is read from. |
| `CoLearner` | type | `analyseEvidence(scope, evidence, request)` and `analyseMessage(scope, message, request)`. Both return the accepted analysis or null. |
| `analyseEvidence`, `analyseMessage` | functions | The same two operations, unbound, for callers that hold the dependencies themselves. |
| `AnalysisModel` | type | `(context, signal) => Promise<StructuredModelResult>`. A real model is wired to it by `analysisRequest`; tests script it. |
| `analysisRequest(context)` | function | The instructions, prompt and schema for one context: the mistake schema, or the chat schema for a student message. |
| `CoLearnerContext` | type | What the model reads: the evidence reference, the module's weak-spot count, and the Submission, Run, Quiz answer or chat message. |
| `CoLearnerScope` | type | `{ studentId, courseId, moduleId, exercise }`, bound by the server once a turn. No model chooses it. |
| `EvidenceAnalysis` | type | A failed Submission (by id), or the failed Run or wrong Quiz answer the turn stored as diagnostic activity. |
| `ChatAnalysis` | type | The student's own message, its evidence and the time it was written. |
| `AnalysisDependencies`, `AnalysisRequest`, `ActivityAnalysis` | types | Wiring and the per-call turn id, weak-spot count and decision recorder. |
| `planningBrief(scope, input)` | function | The brief for the turn's open module. Pure. |
| `buildPlanningBrief(input)` | function | The same builder for any set of unlocked modules. Pure. |
| `PlanningBrief`, `BriefFinding`, `BriefModule`, `PlanningBriefInput` | types | The brief and what it is built from. |
| `planningBriefMove` | constant | The move name the decision log records for a brief. |
| `passageRecord`, `briefPassageIds` | functions | The record a passage finding names, and the passage ids a brief's findings name. |

## Operations

**Analyse evidence** runs on a failed Submission, a failed Run or a wrong first or practice Quiz answer, when the
turn's daily allowance still allows analysis. Preparation refuses evidence that does not belong to the scope: a
Submission read from another student's row, or activity whose student, course, module or exercise differs, returns
null without calling the model. Otherwise the model gets five seconds; the VerifyShield's `checkMistakeAnalysis` then
runs whether or not the move check is switched off, and turns the output into allow, trim or block against the same
evidence. The decision recorder writes the ruling to the decision log, and the run log then gets the row (the model
gets five seconds and the run write one; the decision write is awaited without a bound). A run is `ok` when the verdict accepts an analysis,
`blocked` when there is no verdict or it accepts nothing, and `timeout` when the model missed the deadline; only the
first two carry a verdict, and a timeout or failed model call writes no decision. The accepted analysis, or null, is
returned.

**Analyse a message after the reply** runs after the Teacher's response, for a chat message that carries Python code
or a proposed answer. It uses the same bounded call and check, with the chat schema, which may hold no mistakes; a
result with no observations is blocked like any other. Its target is the student message, so the next Teacher turn on
the exercise can read the accepted analysis.

**Planning brief** is a pure function of the student's verified records across every unlocked module: weak spots,
wrong Quiz answers, mastery below the course threshold, approaches written but not tried, and this turn's retrieved
passages, or the readings of the plan in force. It makes one finding per record, a mistake winning over another
finding on the same record, and lists every record it read. It calls no model and writes nothing. The turn builds and
records it before the Teacher plans and before a turn that may revise the plan; its findings are what a plan step's
reason may quote, and what a materials step's reading may name.

## The run log

Each analysis run records the turn id, the student, course, module and target (exercise, or Quiz question, or
student message and its time), the evidence id, the model and verification times, the tokens the model reported
(`null` when it did not answer), the outcome and verdict, the accepted analysis, and the model's raw output capped at
20,000 characters for staff review. The model's tokens are the Co-learner's own; they are not the Teacher's usage.

## Model choice

`agents/configured-agents.ts` builds the Co-learner with `createConfiguredCoLearner(settings, ...)`: the same saved
settings row that builds the Teacher, giving the Co-learner its own model in `perAgent` mode and the Teacher's model
in shared mode ([ADR 0014](../../../adr/0014-co-learner-diagnoses-teacher-teaches.md)). `agentsAndCoLearnerForTurn`
reads that row once and returns both. Without an analysis run store there is no Co-learner, and the turn runs without
one.

## Retrieval

Retrieval stays in `agents` ([ADR 0016](../../../adr/0016-aws-architecture-proposal-queue-orchestration-and-agentic-rag.md)),
because the standard RAG migration moves it. The Co-learner receives this turn's retrieved passages as Planning brief
input; it does not search.

## Verified imports

- Runtime: `verify-shield` (`checkMistakeAnalysis`), `agents` (`submissionCheckForResult`, `asData` and `dataRule`
  through `index.ts`), and `server/bounded-call.ts` (`callWithin`).
- Type-only: `course` (`QuizQuestion`), `language-model` (`ModelTokenUsage`, `StructuredModelResult`), `storage`
  (`SubmissionStore`, `MistakeAnalysisStore`, `MistakeAnalysisRun`), `verify-shield` (`DiagnosticActivity`,
  `DiagnosticMessage`, `MistakeAnalysisVerdict`), `shared` (`MistakeAnalysis`, the analysis schemas, `ReadingSuggestion`).
- Runtime importers: `turn/handle-turn.ts` (`planningBrief`, `planningBriefMove`), `agents/configured-agents.ts`
  (`createCoLearner`, `analysisRequest`), `verify-shield/decide.ts` (`briefPassageIds`). Type-only:
  `agents/contexts.ts`, `storage/decision-log.ts`, `storage/supabase-decision-log.ts`, `turn/handle-turn.ts`.
- Tests: `co-learner-component.test.ts` drives the interface with in-memory stores and a scripted model: the three
  evidence kinds each give a checked analysis, a run row and a decision; a timeout and a block; evidence from another
  student, course, module or exercise refused; a chat message with no mistakes; one brief finding per record.
  `submission-analysis-turn.test.ts`, `run-quiz-analysis-turn.test.ts` and `chat-analysis-turn.test.ts` drive the same
  operations through the turn handler; `planning-brief.test.ts` covers the builder alone.

## Notes

- The component is the only place the analysis deadline, the analysis check, the run log and the analysis decision
  live. The turn says when to analyse; it never screens or stores the result itself.
- The component writes no mastery and no evidence row; its work never changes the student's standing.
