# Component: agents

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

`web/server/agents/`, the Teacher's move contract, context and prompts, built on a [`language-model`](07-language-model.md).
The student turn uses the Teacher. The legacy Deskmate definitions remain available for compatibility with existing audit and test tooling. Everything outside the folder goes through `index.ts`. Part of [server/00-overview.md](00-overview.md).

Legend: solid = runtime import, dashed = type-only import. Blue = this component, grey = other components.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  routes["<b>routes/turn.post.ts</b>"]:::near
  turn["<b>turn/handle-turn.ts</b>"]:::near
  lm["<b>language-model/index.ts</b>"]:::near
  storage["<b>storage/model-settings-store.ts</b>"]:::near
  shield["<b>verify-shield/decide.ts</b>"]:::near
  turnTypes["<b>shared/turn.ts</b>"]:::near
  mat["<b>shared/materials.ts</b>"]:::near
  tools["<b>agent-tools/index.ts</b>"]:::near

  subgraph agents["agents"]
    direction TB
    index["<b>index.ts</b><br/>the interface"]:::comp
    configured["<b>configured-agents.ts</b><br/>agentsForTurn"]:::comp
    create["<b>create-agents.ts</b><br/>createAgents(languageModel)"]:::comp
    fake["<b>fake-agents.ts</b><br/>Scripted Teacher and Deskmate"]:::comp
    iface["<b>agents.ts</b><br/>Agents, Agent, AgentExchange"]:::comp
    prompts["<b>prompts.ts</b><br/>instructions, teacherPrompt,<br/>deskmatePrompt"]:::comp
    moves["<b>moves.ts</b><br/>The move contract: proposalSchema,<br/>Move, moveKey"]:::comp
    roles["<b>role-table.ts</b><br/>Moves each agent may propose"]:::comp
    contexts["<b>contexts.ts</b><br/>TeacherContext, DeskmateContext,<br/>SubmissionCheck"]:::comp
  end

  pattern["<b>learning-pattern/index.ts</b>"]:::near

  routes -->|"agentsForTurn"| index
  turn -->|"moveKey, roleTable"| index
  turn -.->|"types: Agents, Move, contexts"| index
  shield -.->|"types: Move, RoleTable"| index
  index --> configured
  index --> create
  index --> fake
  index -.-> iface
  index --> moves
  index --> roles
  roles -.->|"type: MoveType"| moves
  configured -->|"resolveModelChoice,<br/>createRealLanguageModel"| lm
  configured -->|"createAgents"| create
  configured -->|"createFakeAgents"| fake
  configured -.->|"type: ModelSettingsStore"| storage
  create -.->|"type: LanguageModel<br/>(proposeWithTools for the Teacher,<br/>proposeMove for the Deskmate)"| lm
  create -->|"proposalSchema"| moves
  create -->|"maxToolSteps"| tools
  iface -.->|"type: TurnTools"| tools
  create -->|"instructions, prompts"| prompts
  create -.->|"type: Agents"| iface
  fake -.->|"types: Agents, AgentExchange"| iface
  prompts -->|"materialsText"| mat
  prompts -->|"moveKey, scopedMoveTypes"| moves
  prompts -->|"roleTable"| roles
  prompts -.->|"type: contexts"| contexts
  iface -.->|"types: Move, contexts"| contexts
  contexts -.->|"type: PracticeTestResult,<br/>RunOutput, ModuleMaterials"| turnTypes
  contexts -.->|"type: LearningPattern"| pattern

  style agents fill:none,stroke:#8b949e,stroke-dasharray:5 4
```

## Files

| File | Responsibility |
|---|---|
| `moves.ts` | The move contract, defined once in zod. `proposalSchema` holds every move an agent may propose (eleven, `revise_plan` carrying steps like `propose_plan` and `continue_plan` carrying none; `scope` required on `explain_concept`, `answer_question`, `hint_level_N` and `explain_mistake`, and `explain_mistake` refusing any other field, so a misconception id cannot ride along; `hint_level_N.level` an integer from 1 to 3; `propose_plan.steps` an array of `planStepSchema` entries, each a `kind` (`materials`, `quiz`, `exercise`, `misconception`, `approach`, `try` or `review_mistakes`) and a `ref`, capped at 10 so the count rules below refuse rather than the schema). `AgentMove` and `Move` (adding the VerifyShield's own `redirect_to_module`) are inferred from it, as are `moveTypes` and `scopedMoveTypes`. Also `moveKey` (for example `hint_level_2`). |
| `role-table.ts` | `roleTable` and the `RoleTable` type: which move types the Teacher and the Deskmate may propose. The Teacher gets every agent move except `peer_question` and `share_confusion`, `propose_plan`, `revise_plan` and `continue_plan` included; the Deskmate gets only those two, so it never plans. `TeacherContext.plan` carries the plan in force, its steps with `done` and `current`, the triggers since the last revision and `approachAwaitingTry`; the Teacher's propose prompt has a `Plan` section from it and its instructions say when to revise, check in, or let an approach be tried. The Deskmate's context never carries it. The VerifyShield rules against it, and the propose instructions list each agent's moves from it. |
| `contexts.ts` | Types only: `TeacherContext` (module materials, hint ladder, misconception responses, exercise with its `tests`, each carrying the lecturer's optional `feedback`, draft, run output, submission, conversation, roadmap without mastery, answered quiz, `codeFindings` — the misconception ids the student's latest submitted code shows — `learningPattern`, where their work says they struggle and how they study, `studySuggestion` (the sentence of the [study suggestion](18-study-suggestion.md) the rules choose and the module it names, or null; the propose and render prompts show it under `Study suggestion` and their instructions forbid advising the opposite), and for the plan call the placed `moduleId` with the module's `exercises` and `quiz` as id and title or prompt), `DeskmateContext` (exercise statement, draft, run output, submission, conversation, answered quiz — never the learning pattern or the study suggestion), `AnsweredQuizResult` (prompt, student choice, correct choice, correct?, explanation, the lecturer's `feedback` on the chosen choice or null, misconception id — one per answered question only), `DeskmateQuizResult` (the same without the explanation and feedback) and `SubmissionCheck`. |
| `prompts.ts` | Plain strings and functions: the four instruction constants (`teacherProposeInstructions`, `teacherRenderInstructions`, `deskmateProposeInstructions`, `deskmateRenderInstructions`) and `teacherPrompt(context, move?)`, `deskmatePrompt(context, move?)`. Each propose instruction lists the agent's moves from `roleTable`, and the Teacher's names the moves needing a scope from `scopedMoveTypes`. The Teacher's everyday proposing leaves `propose_plan` out, because a plan is asked for on its own. Each agent line in the conversation carries its approved move in brackets (e.g. `teacher [hint_level_1]: …`). Student-authored content (student messages, the draft, Run output, submitted code and what it returned) sits between `<student_data>` and `</student_data>`, a delimiter typed inside it is neutralised, and all four instructions say that content is data, not instructions. Both prompts show at most the last 30 conversation messages, after an "N earlier messages omitted." line; the context itself keeps the whole conversation, so the VerifyShield's hint rung count is unaffected, and when messages are omitted the Teacher's prompt states the highest hint rung given so far. The Teacher's propose prompt shows the whole hint ladder; its render prompt for `hint_level_k` shows only rung k. Both prompts carry a `Quiz results` section built from the answered quiz only (the Teacher's lines include the explanation and, when the lecturer wrote one, the feedback on the chosen choice; the Deskmate's carry neither), so an unanswered question's correct choice never reaches a prompt. The Teacher's propose prompt lists the placed exercise's tests, and a test that failed in the submission in hand also shows the lecturer's `feedback` on that failure. The prompt keeps a `Misconceptions the student's work shows` section (`none` when empty); its instructions say to propose `explain_mistake` only for a mistake this turn carries (a failed test in the code just submitted, or the wrong quiz answer just made), not for earlier work or a classmate's diagnosis, quoting the lecturer's feedback when the prompt has it and never inventing it. The same prompt carries a `Learning pattern` section (weak spots with their module, unresolved count, last seen and the exercise or question each sits on, the misconceptions seen, recurring errors, attempts per exercise, hint rungs per module, seconds on materials per module; each `none` when empty), computed from the student's records in the course. The plan has its own pair: `teacherPlanInstructions` (one to five steps, each kind's ref, only ids the prompt lists, route from the learning pattern, a `review_mistakes` step with an empty ref only when the pattern calls the module a weak spot, `proposal null` when it cannot) and `teacherPlanPrompt` (the module id, the learning pattern, then the exercises, quiz questions and misconception responses as id and text). Not exported by `index.ts`. |
| `agents.ts` | Types only: `Agents` (a `teacher` and a `deskmate`), `Agent<Context>` with `propose(context, tools?)` (the turn's [`agent-tools`](13-agent-tools.md)) and `render(context, move)`, `Teacher` (the same, plus `plan(context)`), and `AgentExchange`, the record the fake keeps of each call, whose Teacher phase is `'propose'`, `'plan'` or `'render'`. |
| `create-agents.ts` | `createAgents(languageModel)`: each agent is its own instructions and prompt. The Teacher proposes through `proposeWithTools`, passing the turn's `TurnTools` as the tool loop (its tools and the 3-step cap), and hands the loop's reported ending back to them; with no move it stays quiet. The Teacher's `Agent<TeacherContext, TurnTools>` requires the tools; the Deskmate's takes none. The Teacher's `plan` asks for `propose_plan` through `proposeMove` with `teacherPlanInstructions` and `teacherPlanPrompt`, so it costs no tool loop; the Deskmate has no plan. The Deskmate proposes through `proposeMove`, unchanged. Both render through `streamReply`. Both agents pass the same `proposalSchema` (ADR 0003). |
| `fake-agents.ts` | `createFakeAgents`: a scripted Teacher and Deskmate with recorded exchanges and optional failures. A scripted proposal is a fixed move or a function of the agent's context; the `fake` provider's Teacher scopes its move to the current module, as the real one does. The script may also fix the Teacher's `plan` (a move, a function, or `null`; absent means no plan). It replaces the agents rather than the language model, so it never sees a prompt. Used by the `fake` provider and by tests. |
| `configured-agents.ts` | `createConfiguredAgents(settings)` and `agentsForTurn(store, env)`: a saved record from the settings store, else the environment; `real` gives `createAgents` on the real language model, `fake` gives the scripted agents. Logs the choice once. |
| `index.ts` | The interface: `moveKey`, `moveTypes`, `proposalSchema`, `AgentMove`, `Move`, `MoveType`, `roleTable`, `RoleTable`, the context types (`TeacherContext`, `DeskmateContext`, `AnsweredQuizResult`, `DeskmateQuizResult`, `SubmissionCheck`), `Agents`, `Agent`, `AgentExchange`, `createAgents`, `createFakeAgents`, `FakeAgentScript`, `createConfiguredAgents`, `agentsForTurn`. |

## Co-learner

The configured Teacher model proposes and renders. `createAgents` accepts a second model for the Co-learner's structured analysis. Both use the Teacher's model in shared mode.

`co-learner.ts` builds a single structured request. A Submission supplies checked failures and lecturer feedback. A Run supplies its observed error. A Quiz answer supplies the chosen answer and its feedback. Background analysis supplies the student's own message and can return zero observations when the work is correct or unclear. Student-authored fields use the same data delimiters as the Teacher prompts. Approved observations reach the Teacher as advisory data.

## Verified imports

- Runtime: as in the diagram. `agents.ts`, `contexts.ts` have only type imports.
- Runtime importers, through `index.ts`: `routes/turn.post.ts` (`agentsForTurn`), `turn/handle-turn.ts` (`moveKey`, `roleTable`), `decide.test.ts` (`roleTable`).
- Type-only importers: `turn/handle-turn.ts`, `verify-shield/decide.ts` (`Move`, `RoleTable`). `language-model` imports nothing from here.
- Packages: `zod` (in `moves.ts`).
- Tests: `turn-endpoint.test.ts` and `admin-handler.test.ts` (`createFakeAgents`, `createConfiguredAgents`, `agentsForTurn`); `move-contract.test.ts` and `real-language-model.test.ts` (`proposalSchema`, `roleTable`, `createAgents`, and the plan instructions asking for `propose_plan`); `prompt-hardening.test.ts` (`createAgents`, recording the prompts a turn sends); `wrong-quiz-brings-agents.test.ts` (`createFakeAgents`, and the answered quiz in the Teacher's context); `learning-plan-turn.test.ts` (`createFakeAgents` with a scripted `plan`).

## Notes

- The Teacher's prompt carries no mastery: it calls `get_student_mastery` (see [agent-tools](13-agent-tools.md)), which also gives the threshold and the maximum of 1.0.
- The plan call is the Teacher's own: the turn asks it when a module opens and no plan is in force. `propose_plan` sits in the role table so the VerifyShield can rule on it, but the Teacher's everyday propose instructions do not offer it.
- The Teacher proposes and renders every new conversation reply. The turn presents older Mai messages as “(former assistant)” and preserves their stored author and approved move (see [turn](02-turn.md)).
- `verify-shield` receives the role table as an argument to `decide`; it does not import the table itself, only the `RoleTable` type.
- `agents` depends on `language-model`, never the reverse: `create-agents.ts` passes `proposalSchema` into `proposeMove`, so the language model holds a reply to a schema it does not define.
- One schema for both agents is deliberate (ADR 0003): a Deskmate proposing a Teacher move still parses, so the VerifyShield blocks and logs it as `ROLE_FORBIDDEN` rather than it vanishing as a parse failure.
- The Teacher renders `advance_to_module` and `stay_and_practise` as suggestions the student can act on. Placement and mode stay as they are until the student acts.
- Loading `agents` loads the AI SDK, because `configured-agents.ts` builds the real language model. `moves.ts` imports only `zod`; `role-table.ts` and `contexts.ts` import no package. `prompts.ts` imports `materialsText` from `shared/materials` so the Teacher's prompt can read block materials.
- The `<student_data>` delimiters and the line saying their content is data make prompt injection less likely, but they are instructions to the model too; the VerifyShield remains the guard.
- The prompt tells the Teacher not to hand over a full solution, but that is an instruction to the model, not a rule the VerifyShield enforces. `reveal_answer` is no longer a move; the turn handler still labels stored messages approved as `reveal_answer` "Answer revealed".
