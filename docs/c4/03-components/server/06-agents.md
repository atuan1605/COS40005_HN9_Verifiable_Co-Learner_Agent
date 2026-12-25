# Component: agents

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

`web/server/agents/`, the Teacher's move contract, context and prompts, built on a [`language-model`](07-language-model.md).
Everything outside the folder goes through `index.ts`. Part of [server/00-overview.md](00-overview.md).

Legend: solid = runtime import, dashed = type-only import. Blue = this component, grey = other components.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  routes["<b>routes/turn.post.ts</b>"]:::near
  turn["<b>turn</b>"]:::near
  lm["<b>language-model/index.ts</b>"]:::near
  storage["<b>storage/model-settings-store.ts</b>"]:::near
  shield["<b>verify-shield</b>"]:::near
  turnTypes["<b>shared/turn.ts</b>"]:::near
  mat["<b>shared/materials.ts</b>"]:::near
  tools["<b>agent-tools/index.ts</b>"]:::near

  subgraph agents["agents"]
    direction TB
    index["<b>index.ts</b><br/>the interface"]:::comp
    configured["<b>configured-agents.ts</b><br/>agentsAndCoLearnerForTurn"]:::comp
    create["<b>create-agents.ts</b><br/>createAgents(languageModel)"]:::comp
    iface["<b>agents.ts</b><br/>Agents, Agent"]:::comp
    prompts["<b>prompts.ts</b><br/>instructions, teacherPrompt"]:::comp
    moves["<b>moves.ts</b><br/>The move contract: proposalSchema,<br/>Move, moveKey"]:::comp
    names["<b>move-names.ts</b><br/>containsMoveIdentifier,<br/>stripMoveLabel"]:::comp
    roles["<b>role-table.ts</b><br/>Moves the Teacher may propose"]:::comp
    contexts["<b>contexts.ts</b><br/>TeacherContext,<br/>SubmissionCheck"]:::comp
    feedback["<b>submission-feedback.ts</b><br/>submissionCheckForResult"]:::comp
    research["<b>research.ts</b><br/>Teacher research: search,<br/>grade, rewrite"]:::comp
  end

  coLearner["<b>co-learner/index.ts</b>"]:::near
  passages["<b>passage-search/index.ts</b>"]:::near
  pattern["<b>learning-pattern/index.ts</b>"]:::near

  routes -->|"agentsAndCoLearnerForTurn"| index
  turn -->|"moveKey, roleTable, stripMoveLabel,<br/>submissionCheckForResult"| index
  turn -.->|"types: Agents, Move, contexts"| index
  shield -.->|"types: Move, RoleTable"| index
  shield -->|"containsMoveIdentifier"| index
  index --> configured
  index --> create
  index -.-> iface
  index --> moves
  index --> roles
  index --> names
  names -->|"moveTypes"| moves
  prompts -->|"stripMoveLabel"| names
  index --> research
  index --> feedback
  research -->|"search(courseId, query, k)"| passages
  turn -->|"researchOperation"| index
  configured -->|"createCoLearner, analysisRequest"| coLearner
  coLearner -.->|"type: CoLearner"| index
  coLearner -->|"submissionCheckForResult"| index
  contexts -.->|"type: LearningContext"| coLearner
  roles -.->|"type: MoveType"| moves
  configured -->|"resolveModelChoice,<br/>createRealLanguageModel"| lm
  configured -->|"createAgents"| create
  configured -.->|"type: ModelSettingsStore"| storage
  create -.->|"type: LanguageModel<br/>(proposeWithTools for the Teacher)"| lm
  create -->|"proposalSchema"| moves
  create -->|"maxToolSteps"| tools
  iface -.->|"type: TurnTools"| tools
  create -->|"instructions, prompts"| prompts
  create -.->|"type: Agents"| iface
  prompts -->|"submissionCheckForResult"| feedback
  prompts -->|"materialsText"| mat
  prompts -->|"scopedMoveTypes"| moves
  prompts -->|"roleTable"| roles
  prompts -.->|"type: contexts"| contexts
  prompts -->|"weakSpotFor"| pattern
  iface -.->|"types: Move, contexts"| contexts
  contexts -.->|"type: PracticeTestResult,<br/>RunOutput, ModuleMaterials"| turnTypes

  style agents fill:none,stroke:#8b949e,stroke-dasharray:5 4
```

## Files

| File | Responsibility |
|---|---|
| `moves.ts` | The move contract, defined once in zod. `proposalSchema` holds every move an agent may propose (ten, `request_plan` carrying a scope, `revise_plan` carrying steps like `propose_plan` and `continue_plan` carrying none; `scope` required on `explain_concept`, `answer_question`, `hint_level_N`, `explain_mistake` and `request_plan`, with `explain_mistake` refusing any other field, so a misconception id cannot ride along; `hint_level_N.level` an integer from 1 to 3; `propose_plan.steps` an array of `planStepSchema` entries, each a `kind` (`materials`, `quiz`, `exercise`, `approach`, `try` or `review_mistakes`; the retired `misconception` kind is refused) and a `ref`, capped at 10 so the count rules below refuse rather than the schema). `AgentMove` and `Move` (adding the VerifyShield's own `redirect_to_module`) are inferred from it, as are `moveTypes` and `scopedMoveTypes`. Also `moveKey` (for example `hint_level_2`). |
| `move-names.ts` | The move names as they would show up in words for a student, both patterns built from `moveTypes`. `containsMoveIdentifier` finds a whole identifier anywhere (the VerifyShield's `internal_move_identifier` rule); `stripMoveLabel` cuts the labels a text starts with, such as `teacher [answer_question]:`, `[hint_level_2]` or `Approved move: explain_concept`, and is applied to the Teacher's words before they are ruled and to earlier messages before they enter a prompt. |
| `role-table.ts` | `roleTable` and the `RoleTable` type: which move types the Teacher may propose: every agent move, `propose_plan`, `revise_plan` and `continue_plan` included. `TeacherContext.plan` carries the plan in force, its steps with `done` and `current`, the triggers since the last revision and `approachAwaitingTry`; the Teacher's propose prompt has a `Plan` section from it and its instructions say when to revise, check in, or let an approach be tried. The VerifyShield rules against it, and the propose instructions list the Teacher's moves from it. |
| `contexts.ts` | Types only. `TeacherContext` is two kinds of input: one nested `learning: LearningContext` from the [Co-learner](21-co-learner.md) (the whole-course learning pattern, earlier checked analyses, earlier Quiz answers, this turn's analysis and the Planning brief), and the Teacher's own current-turn evidence and course content (module materials, hint ladder, exercise with its `tests`, each carrying the lecturer's optional `feedback`, draft, run output, submission, conversation, roadmap without mastery, this turn's `quizAnswer` with its `questionId` and the student's chosen text, `studySuggestion` (the sentence of the [study suggestion](18-study-suggestion.md) the rules choose and the module it names, or null; the propose and render prompts show it under `Study suggestion` and their instructions forbid advising the opposite), `researchFindings` (this plan or revision's passage findings, kept apart from the Planning brief), and for the plan call the placed `moduleId` with the module's `exercises` and `quiz` as id and title or prompt, plus the plan in force). Also `AnsweredQuizResult` (prompt, student choice, correct choice, correct?, explanation, the lecturer's `feedback` on the chosen choice or null; one per answered question only) and `SubmissionCheck`. |
| `prompts.ts` | Plain strings and functions: the instruction constants (`teacherProposeInstructions`, `teacherRenderInstructions`, `teacherFindInstructions`), `teacherPrompt(context, move?)` and `teacherFindPrompt(context)`. The last two write a Find's reply from the retrieved passages, any research support and the last four messages, with none of the module's content. The propose instruction lists the Teacher's moves from `roleTable` and names the moves needing a scope from `scopedMoveTypes`. The Teacher proposes `request_plan` in response to an explicit chat request. A separate call proposes the plan steps. In the propose prompt each agent line in the conversation carries its approved move in brackets (e.g. `teacher [hint_level_1]: …`). A prompt that asks for words (render, Find, reading, query rewrite) shows no move name: the lines carry the speaker alone, a label stored in an earlier message is cut, and the render prompt ends by asking for the approved move in plain words. Student-authored content (student messages, the draft, Run output, submitted code and what it returned) sits between `<student_data>` and `</student_data>`, a delimiter typed inside it is neutralised, and every instruction says that content is data, not instructions. The prompts show at most the last 30 conversation messages, after an "N earlier messages omitted." line; the context itself keeps the whole conversation, so the VerifyShield's hint rung count is unaffected, and when messages are omitted the Teacher's prompt states the highest hint rung given so far. The Teacher's propose prompt shows the whole hint ladder; its render prompt for `hint_level_k` shows only rung k. The prompts carry a `Quiz results` section built from the answered quiz only (its lines include the explanation and, when the lecturer wrote one, the feedback on the chosen choice), so an unanswered question's correct choice never reaches a prompt. One adapter, `answeredQuiz(context)`, merges this turn's `quizAnswer` with `context.learning.earlierQuizAnswers` in the module's quiz order, so the two Quiz inputs reach a prompt as one list. The Teacher's propose prompt lists the placed exercise's tests, and a test that failed in the submission in hand also shows the lecturer's `feedback` on that failure. Its instructions say to propose `explain_mistake` only for a mistake this turn carries (a failed test in the code just submitted, or the wrong quiz answer just made), not for earlier work or a classmate's diagnosis, quoting the lecturer's feedback when the prompt has it and never inventing it. The same prompt carries a `Learning pattern` section from `context.learning.learningPattern` (weak spots with their module, unresolved count, last seen and the exercise or question each sits on, recurring errors, attempts per exercise, hint rungs per module, seconds on materials per module; each `none` when empty). Only the propose call, `teacherPrompt` with no move, then adds weak-spot failure provenance and Recurring mistakes. A provisional item is worded "a possibility, not a diagnosis"; a resolved Recurring mistake is worded "not a current difficulty"; an available empty list is `none`. When `recurringMistakesUnavailable` is set, the prompt says nothing about Recurring mistakes, and the propose instructions tell the Teacher not to state any. Render, plan and reading prompts do not carry these lines. The State version is not rendered. A `Planning brief` section follows it (`planningBriefLines`), from `context.learning.planningBrief`, listing each finding's id, sentence and module, or `none`, and a separate `Research findings` section (`researchFindingsLines`) does the same from `context.researchFindings`; the plan instructions say a step's `reason` may name a finding in either and its `reading` may name a research finding's passage. The plan has its own pair: `teacherPlanInstructions` (one to five steps, each kind's ref, only ids the prompt lists, a reason naming a Planning brief or research finding, a reading naming a research finding's passage, route from the learning pattern, a `review_mistakes` step with an empty ref only when the pattern calls the module a weak spot, `proposal null` when it cannot) and `teacherPlanPrompt` (the module id, the learning pattern, the Planning brief, the research findings, answered quiz results and verified submission checks when present, then the exercises and quiz questions as id and text). Not exported by `index.ts`. |
| `research.ts` | The Teacher's research, behind `index.ts`. It runs only for a Find. `researchOperation(scope, question, conversation, search, config, rewrite)` takes the course id and module name, the module conversation, the `PassageSearch`, a `ResearchConfig` and a `QueryRewriter`; it searches the top k passages, keeps those at or above the threshold and rewrites at most twice when nothing passes, and returns a `ResearchResult` (adaptive research also lists in `cleared` the best passages that reached the threshold, whatever its assessment made of them) whose `classification` still stores `needs_reading` or `no_retrieval`. `defaultResearchConfig` gives k 5, threshold 0.85 and at most 3 passages. `researchFindingsFor(passages)` turns the passages behind a plan or revision into research findings: a finding per passage, its id and sentence from `passageFindingId` and `passageFindingText`, plus `documentTitle`, `section` and `page`, deduplicated and sorted by id. |
| `submission-feedback.ts` | `submissionCheckForResult(tests, result, index)`: the exercise check a result belongs to, so a failed test's lecturer feedback can follow it. Used by `prompts.ts` and re-exported by `index.ts`. |
| `agents.ts` | Types only: `Agents` (a `teacher` and an optional `rewriteQuery`), `Agent<Context>` with `propose(context, tools?)` (the turn's [`agent-tools`](13-agent-tools.md)) and `render(context, move)`, and `Teacher` (the same, plus `answerFind(context)`, the reply to a Find, and `plan(context)`). |
| `create-agents.ts` | `createAgents(languageModel)`: the Teacher is its own instructions and prompt, and `rewriteQuery` runs on the Teacher's model in both `shared` and `perAgent` mode, so a rewrite's tokens land in the Teacher's `turn` run. It proposes through `proposeWithTools`, passing the turn's `TurnTools` as the tool loop (its tools and the 3-step cap), and hands the loop's reported ending back to them; with no move it stays quiet. The Teacher's `Agent<TeacherContext, TurnTools>` requires the tools. The Teacher's `plan` asks for `propose_plan` through `proposeMove` with `teacherPlanInstructions` and `teacherPlanPrompt`, so it costs no tool loop. `answerFind` streams with `teacherFindInstructions` and `teacherFindPrompt`, which carry the passages, any research support and the last four messages, and none of the module's content. It renders through `streamReply` and passes `proposalSchema` (ADR 0003). The turn buffers every rendered reply whole and releases it only once the VerifyShield's Response package gate allows it (ADR 0023); no rendered delta reaches the student directly. |
| `configured-agents.ts` | `createConfiguredAgents(settings)` and `agentsAndCoLearnerForTurn(store, env, options?)`: a saved record from the settings store, else the environment; `real`, the only provider, gives `createAgents` on the real language model. `agentsAndCoLearnerForTurn` reads that row once and also builds the [Co-learner](21-co-learner.md) with `createConfiguredCoLearner` when an analysis run store is passed, so shared or `perAgent` mode chooses both models from the same settings. Logs the choice once. |
| `index.ts` | The interface: `moveKey`, `proposalSchema`, `AgentMove`, `Move`, `MoveType`, `roleTable`, `RoleTable`, the context types (`TeacherContext`, `AnsweredQuizResult`, `SubmissionCheck`), `submissionCheckForResult`, `Agents`, `Agent`, `createAgents`, `createConfiguredAgents`, `agentsAndCoLearnerForTurn`, `createConfiguredCoLearner`. |

## Co-learner

The Co-learner is its own component ([server/21-co-learner.md](21-co-learner.md)); see **Co-learner agent** in `CONTEXT.md`. It proposes no move, so it is not in the role table; the VerifyShield's check on its analysis is logged as its own decision. The configured Teacher model proposes and renders. The Teacher also carries `takeUsage()` from its language model, which the turn reads for the Teacher run log, including the tokens a query rewrite spends. `agentsAndCoLearnerForTurn` builds the Co-learner from the same settings row, with its own model in `perAgent` mode and the Teacher's in shared mode.

This component keeps the Teacher's research (`research.ts`, reached also through `Agents.rewriteQuery`). The turn runs it only for a Find ([turn](02-turn.md)): no rule decides whether to search, and no move is proposed or ruled first. `researchOperation` searches the top k passages through `PassageSearch`, keeps those at or above the threshold, and, when the question itself finds none that passes, rewrites the query at most twice. The rewrites come from `Agents.rewriteQuery`, which asks the Teacher's own model (`proposeMove`, `queryRewriteSchema`) for up to three standalone queries from the question, the module name and the last four messages; when it fails or returns none, the rule-based rewrite is used instead (the content words of the question). `pnpm off-eval:find` measures the threshold over labelled questions (`web/off-eval/find/`, results in `web/off-eval/README.md`). At most three passages go into `TeacherContext.passages`, written into the prompt between the student-data delimiters so their text is data. k, the threshold and the rewrites are `ResearchConfig` (`TurnEnvironment.retrieval`). The reply to a Find (`answerFind`) is buffered; the Teacher's `suggestReading(context, reply)`, shown its own reply, names one passage id before release, and the turn takes the highest-scoring passage when it names none that was handed on. The VerifyShield's `ruleResponsePackage` rules reply and suggestion as one package; a blocked package is replaced by the could-not-answer message, and an approved card, with the file's `url`, is stored with its reply. When the passage search throws, `researchOperation` throws `ResearchSearchFailed` carrying the rounds completed before it, and the turn records the research as outcome `search_failed` ([turn](02-turn.md)); a rewriter that throws is not a search failure and falls back to the rule-based rewrite. Each research run is stored as a `teacher` decision (`retrieve_passages`, rule `reading_suggestion_retrieved`, or the package's failing rule) carrying a `retrieval` record of the classification, each round's query, passage ids and scores, and the suggestion verdict, recorded even when the reply fails to render. Retrieval rows written before this change keep `co_learner` as stored; nothing is rewritten, and every stored hash still verifies. Research writes no evidence and changes no mastery. A research run that hands on at least one passage in a module with no plan is a first sign for a plan: the turn builds research findings from those passages, and the plan's materials step may carry a `reading` naming one (rule 14c). The Teacher's `propose_plan` or `revise_plan` decision then carries those findings as its `research` payload (`researchFindingsFor`); it holds no findings, so no `research`, when the plan had no passage behind it.

The Planning brief moved with the Co-learner, and `TeacherContext.learning` now carries it along with the learning pattern and the earlier analyses and Quiz answers, so `contexts.ts` names only the `LearningContext` type. It is a pure function of the student's verified records, not a model call: the turn builds it before the Teacher plans or before a turn that may revise the plan, puts it in the Teacher's context, and records it as its own `co_learner` decision (`planning_brief`, rule `planning_brief_records`, reason `BRIEF_FROM_RECORDS`) when the plan is proposed or actually revised. Its findings come from the student's verified records and it carries no passages. A plan step's reason may quote one of its findings, and the VerifyShield checks each quoted finding against the brief's records, while a passage reason or reading is grounded on the separate research findings. The student never sees the brief.

## Teacher output contract (version 2)

Version 2 is the **Response package** (ADR 0023): the move, the reply and any reading suggestion, typed as `ResponsePackage` in `verify-shield` and ruled by its one entry point `ruleResponsePackage`; the type is pinned by `web/tests/verify-shield/response-package-contract.test-d.ts`. The Teacher's outputs are documented here, not changed by this shape: the proposal schema in `moves.ts` is the one shape every reply parses against; the role table says which of its moves the Teacher may propose, and the VerifyShield rules every proposal against it; an approved teaching move is one rendered message for the student; a reading suggestion is at most one passage id from those handed on the turn; and a plan is a proposal or revision of one to five steps, each with a kind, a ref, optionally a reason naming a Planning brief or research finding, and optionally a reading naming one research-finding passage. The Teacher's inputs are the nested `learning: LearningContext` plus its own current-turn evidence and course content, pinned by `web/tests/agents/teacher-context-contract.test-d.ts`, which fails typecheck if a flat cross-event field or a raw history field returns.

## Bounded adaptive research

`researchOperation` accepts optional adaptive options, leaving its existing Standard search and rewrite behavior
unchanged when absent. Only `research.ts` creates the passage search it is given, bound to the course by the server; every
Extra Materials file is readable, whatever the student has unlocked. The internal
`adaptive-research.ts` workflow receives that read-only search, public module content and an injected assessor;
it imports passage types only and cannot reach a raw store, another course or private student history.

The initial authorized Standard search is assessed for relevance, coverage and contradictions. A sufficient result
stops as Standard research. Otherwise the assessor may request additional queries (independent ones run together)
or public content of an allowed module. Only source ids actually shown/read may support the answer. Contradictory
passages are removed, invented ids and unauthorized actions are refused, and `passages` holds only evidence accepted by a valid
assessment; `cleared` keeps the best passages that reached the threshold, contradictory ones included, and a Find answers from those when none was accepted. All requested action ids are validated before accepting support or stopping early.
Accepted evidence keeps the text that was assessed, even if re-ingestion replaces the same stable passage id
between rounds. Learning summaries are reduced to allowed module ids and bounded unresolved counts.

Hard ceilings are three evidence rounds, four queries, eight read-tool calls, three assessments and a ten-second
phase deadline; overrides can only reduce them. Counts are reserved before parallel work begins. Question/query,
source excerpts and descriptor lists are bounded. Timeout or failure returns an explicit stop reason and a detached
trace, so late non-cancellable local work cannot alter a returned result or start another action. The trace keeps
actions, ids, coverage and counters, never private model reasoning. `adaptive-research.test.ts` drives the public
research operation with a scripted assessor and the existing in-memory search.

`createAgents` exposes optional `assessResearch` when its Teacher language model supports the existing structured
`analyse` operation. Dedicated research instructions and `research-prompts.ts` whitelist source ids/content,
allowed module descriptors, minimized difficulty counts and remaining budgets. They neutralize data delimiters,
bound fields/excerpts and reject prompts over 32,000 characters before a provider call. Every assessment requests
at most 512 output tokens with the research abort signal and no provider retries. No student reply is generated
by this assessment step. `research-assessment-model.test.ts` covers the provider seam and pins the separate
`teacher-prompts/research-assessment.txt`; the existing Teacher snapshots stay unchanged.

Assessment usage is accumulated separately because `analyse` reports its own tokens. Teacher `takeUsage` combines
it with proposing/rendering/rewriting usage and resets both exactly once, retaining usage reported with invalid
assessment output. In shared or per-agent mode this uses the Teacher model; the Co-learner configuration is
untouched. The turn enables this step only when server runtime configuration `agenticResearch` (`NUXT_AGENTIC_RESEARCH`)
is `on`, `true` or `1`; the default is `off`, and turning it off rolls back on the next configured server start
([routes](01-routes.md), [turn](02-turn.md)).

## Comparing Standard and Agentic research

`web/off-eval/research/compare.ts` drives five scripted question classes (simple, multi-part, prerequisite gap,
conflicting and insufficient evidence) through `researchOperation` twice: the legacy Standard search and Agentic
research, on identical scripted passages and assessments. It reports relevance against the expected passages,
coverage and stop reason, supporting and conflicting counts, handed citation ids, calls, latency and tokens, and
trace cases for an evidence-dependent query, early stop, an unauthorized action, an exhausted budget, a failed
search and an assessment timeout. `web/tests/evaluation/research-comparison.test.ts` writes `results/latest.{json,md}`
(ignored) and compares the retained `baseline.json`. Tokens are zero because no model is called: this measures the
workflow, its authorization and its budgets, not the model's relevance judgment or teaching quality. A
reduced-limit sweep (one round, query and assessment; one tool) shows the three-round, four-query, eight-tool,
three-assessment and ten-second defaults are needed by the multi-part, prerequisite and insufficient-evidence
classes, while the simple and conflicting classes settle in one assessment; the 512-token assessment cap stays
pinned by `research-assessment-model.test.ts`. See [ADR 0024](../../../adr/teacher-and-verify-shield.md#0024-agentic-research-is-bounded-and-hands-on-only-assessed-evidence).

## Verified imports

The runtime import permissions are enforced by `web/tests/component-imports.test.ts` in the normal
test command and CI. Teacher code may not import stores, the student model or Co-learner internals.
Type-only imports are erased and are permitted. Only `agents/research.ts` may import the passage search's
interface; any other agents file and the Co-learner are rejected. The research operation stays in `agents`
under [ADR 0020](../../../adr/co-learner.md#0020-the-co-learner-owns-student-intelligence-and-the-teacher-owns-research) until the
Standard RAG migration. Spec #420 originally named the ownership decision ADR 0019, whose number was
already used for Quiz retries.

- Runtime: as in the diagram. `agents.ts`, `contexts.ts` have only type imports; `prompts.ts` also imports `weakSpotFor` from `learning-pattern` so the plan instructions can offer a `review_mistakes` step.
- Runtime importers, through `index.ts`: `routes/turn.post.ts` (`agentsAndCoLearnerForTurn`), `turn/` (`moveKey`, `roleTable`, `submissionCheckForResult`), `co-learner/analyse.ts` (`submissionCheckForResult`), `decide.test.ts` (`roleTable`).
- Type-only importers: `turn/`, `verify-shield/decide.ts` (`Move`, `RoleTable`); `agents/contexts.ts` (`LearningContext` from `co-learner`). `language-model` imports nothing from here.
- Packages: `zod` (in `moves.ts`).
- Tests: the scripted Teacher, `createFakeAgents` with its `AgentExchange` records, lives in `web/tests/support/fake-agents.ts` (also used by `web/off-eval/run.ts`); it is no longer a provider the server can run. `turn-endpoint.test.ts` and `admin-handler.test.ts` (`createFakeAgents`, `createConfiguredAgents`, `agentsAndCoLearnerForTurn`); `move-contract.test.ts` and `real-language-model.test.ts` (`proposalSchema`, `roleTable`, `createAgents`, and the plan instructions asking for `propose_plan`); `prompt-hardening.test.ts` (`createAgents`, recording the prompts a turn sends); `wrong-quiz-brings-agents.test.ts` (`createFakeAgents`, and this turn's Quiz answer in the Teacher's context); `teacher-context-contract.test-d.ts` (`TeacherContext`, `LearningContext`); `learning-plan-turn.test.ts` (`createFakeAgents` with a scripted `plan`, and a step reason the brief grounds); `teacher-prompts.test.ts` pins the propose, render, plan, reading and query rewrite prompts, with the rewrite snapshot in `tests/teacher-prompts/rewrite.txt`. The propose pin also has the unavailable and empty Recurring-mistakes variants (`propose-recurring-unavailable.txt`, `propose-recurring-none.txt`); render, plan and reading stay byte-identical. The Planning brief's own tests (`planning-brief.test.ts`) and the Co-learner interface tests (`co-learner-component.test.ts`) now import from `server/co-learner`.

## Notes

- The Teacher's prompt carries no mastery: it calls `get_student_mastery` (see [agent-tools](13-agent-tools.md)), which also gives the threshold and the maximum of 1.0.
- The plan call is the Teacher's own: the turn asks it on a failed verified submission, a wrong quiz answer in a Teacher turn or a student request when no plan is in force. `propose_plan` sits in the role table so the VerifyShield can rule on it, but the Teacher's everyday propose instructions do not offer it.
- The Teacher proposes and renders every conversation reply.
- `verify-shield` receives the role table as an argument to `decide`; it does not import the table itself, only the `RoleTable` type.
- `agents` depends on `language-model`, never the reverse: `create-agents.ts` passes `proposalSchema` into `proposeMove`, so the language model holds a reply to a schema it does not define.
- The schema holds every move an agent may propose, not only the Teacher's (ADR 0003): a move the role table does not list still parses, so the VerifyShield blocks and logs it as `ROLE_FORBIDDEN` rather than it vanishing as a parse failure.
- The Teacher renders `advance_to_module` and `stay_and_practise` as suggestions the student can act on. Placement and mode stay as they are until the student acts.
- Loading `agents` loads the AI SDK, because `configured-agents.ts` builds the real language model. `moves.ts` imports only `zod`; `role-table.ts` and `contexts.ts` import no package. `prompts.ts` imports `materialsText` from `shared/materials` so the Teacher's prompt can read block materials.
- The `<student_data>` delimiters and the line saying their content is data make prompt injection less likely, but they are instructions to the model too; the VerifyShield remains the guard.
- The prompt tells the Teacher not to hand over a full solution, but that is an instruction to the model, not a rule the VerifyShield enforces. `reveal_answer` is no longer a move; the turn handler still labels stored messages approved as `reveal_answer` "Answer revealed".
- The Planning brief is built from the same records the learning pattern reads, across every unlocked module, so a finding from an earlier module reaches a later module's brief. It is not stored in the state the student receives; staff read it beside the decision.

- The turn optionally adds Teacher-owned `research` support (route, coverage, stop reason and assessed public module text), separate from Learning context v2 and Research findings. Only that optional render section changes prompts; legacy prompts remain byte-identical. A Find answers from the passages above the threshold even when research stopped as insufficient, conflicting or out of budget, and the research lines instruct the Teacher to say the coverage is incomplete. Only no passage at all is "nothing found"; a failed, timed-out or invalid run is a failed search. Search and assessment failures are distinguished in the trace.
