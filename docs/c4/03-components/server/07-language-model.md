# Component: language-model

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

`web/server/language-model/`, a model that proposes a move and answers in words, given instructions, a prompt and, for a
proposal, the schema to hold the reply to. A proposal is asked for either as JSON in the text or as a tool call the model
must make; words come back either streamed or whole. It does not know who is asking or which moves exist: the
[`agents`](06-agents.md) component writes the instructions and the prompt and passes the proposal schema. It holds the
OpenAI-compatible client, the scripted model, the saved model settings and the administrator's
connection checks. Everything outside the folder goes through `index.ts`. Part of
[server/00-overview.md](00-overview.md).

Legend: solid = runtime import, dashed = type-only import. Blue = this component, grey = other components, brown = external.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  classDef ext fill:#8a5a00,stroke:#5c3c00,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  agents["<b>agents/</b><br/>configured-agents.ts, create-agents.ts"]:::near
  admin["<b>admin</b>"]:::near
  storage["<b>storage/model-settings-store.ts</b><br/>and supabase-model-settings-store.ts"]:::near
  llm["<b>LLM provider</b>"]:::ext

  subgraph lm["language-model"]
    direction TB
    index["<b>index.ts</b><br/>the interface"]:::comp
    iface["<b>language-model.ts</b><br/>LanguageModel:<br/>proposeMove, proposeWithTools(…, loop),<br/>reply, streamReply"]:::comp
    choice["<b>model-choice.ts</b><br/>resolveModelChoice, ModelSettings"]:::comp
    real["<b>real-language-model.ts</b><br/>OpenAI-compatible client"]:::comp
    provider["<b>provider-language-model.ts</b><br/>Calls, schema in instructions or in a tool,<br/>streaming"]:::comp
    fake["<b>fake-language-model.ts</b><br/>createFakeLanguageModel"]:::comp
    conn["<b>connection-test.ts</b><br/>testConnection"]:::comp
  end

  agents -->|"resolveModelChoice,<br/>createRealLanguageModel"| index
  agents -.->|"type: LanguageModel, ModelSettings;<br/>passes its proposalSchema to proposeMove"| index
  admin -->|"resolveModelChoice,<br/>testConnection, UnusableSettingsError"| index
  storage -.->|"type: ModelSettings"| index
  index --> choice
  index --> real
  index --> fake
  index --> conn
  index -.-> iface
  real -->|"createProviderLanguageModel"| provider
  real -.->|"type: LanguageModel"| iface
  provider -.->|"type: LanguageModel"| iface
  fake -.->|"type: LanguageModel, ProposalSchema"| iface
  conn --> real
  conn -.->|"type: ModelSettings, ModelChoice"| choice
  conn -->|"ai SDK, HTTPS"| llm
  real -->|"ai SDK, HTTPS"| llm

  style lm fill:none,stroke:#8b949e,stroke-dasharray:5 4
```

## Files

| File | Responsibility |
|---|---|
| `language-model.ts` | Interface only. The provider model also counts the tokens of `proposeMove`, `proposeWithTools`, `streamReply` and `reply` and hands them over with `takeUsage()` (resetting the count) for the Teacher run log; `analyse` reports its own tokens and returns the reply text as `raw`. `LanguageModel` with `proposeMove(instructions, prompt, schema)`, generic over the schema it is given (a `ProposalSchema`: `{ proposal: … \| null }`), which returns the parsed proposal or null and rejects when two replies in a row do not parse or the call fails; `proposeWithTools(instructions, prompt, schema, loop)`, the same proposal asked for as a tool call; `loop.tools` are the caller's own `ModelTool`s (name, description, input schema, `run`) the model may call first and `loop.maxSteps` caps the steps; it returns `{ proposal, ended }`, where `ended` is `proposed` (the proposal tool was called), `step_cap` (every step was spent without it) or `stopped` (the loop ended sooner without it), decided here and nowhere else; `streamReply(instructions, prompt)`, which yields the words of one reply; and `reply(instructions, prompt)`, which returns them whole and, unlike the stream, reaches the caller with the provider's own message when the request fails. |
| `provider-language-model.ts` | `createProviderLanguageModel(model)`: the `generateText` / `streamText` calls (package `ai`), holding the reply to the caller's schema. For a JSON proposal it writes that schema's JSON shape into the instructions because the provider accepts `json_object` but not `json_schema`; for a tool-call proposal the schema travels in the tool definition and is spelled out in the instructions too, with `tool_choice` required and no `response_format`; a provider that refuses that `tool_choice` with a 400 (DeepSeek in thinking mode) is asked once more with `tool_choice` auto and an instruction to answer through `propose`, and the model keeps asking that way from then on. The loop stops at `hasToolCall` or at `stepCountIs(maxSteps)`. A call to `propose` that breaks the schema runs the loop again, three times in all, before the error reaches the caller. The caller's tools are offered beside `propose` and run between steps. `proposeMove` asks once more when a reply does not parse, breaks the schema, or is empty (`NoObjectGeneratedError`, `NoOutputGeneratedError`), and nothing here retries a network or provider error (`maxRetries: 0`, so the SDK's own retries are off too). The tool is named `propose` and carries only the caller's schema, so no move is known here. Internal. |
| `real-language-model.ts` | Builds the OpenAI-compatible provider (`@ai-sdk/openai-compatible`) with `supportsStructuredOutputs: false` and hands it to `createProviderLanguageModel`. |
| `fake-language-model.ts` | `createFakeLanguageModel(script)`: the same interface answered from a script instead of a provider, with every call recorded. `steps` is one entry per step of `proposeWithTools` (a step carrying a `proposal` is the tool call, a step naming none is a step that does not propose, `stop` ends the loop early with no move, and its `toolCalls` run the caller's tools for real, their results kept in `toolResults`, an `Error` is a refused request), `proposals` the JSON of each `proposeMove` and `replies` the words of each `reply` and `streamReply`. A call past the end of its list fails, so a script that runs short is reported rather than quietly answering nothing. |
| `connection-test.ts` | `testConnection(settings, options?)` checks a plain reply and one proposal tool call for the Teacher. Separate mode adds a bounded structured-response probe for the Co-learner, one for the Interviewer and, when it has a model name of its own, one for the Assistant. Each result is timed as `{ ok, ms, error? }` and redacts the API key from failure text. Invalid settings are rejected before provider calls. |
| `model-choice.ts` | `resolveModelChoice` validates a shared provider, API key and base URL. The requested role chooses its override in separate mode; the Interviewer and the Assistant use the Teacher's name while theirs is blank, and shared mode uses the one name. Production accepts the approved `https://api.deepseek.com` address. |
| `index.ts` | The interface: `LanguageModel`, `ProposalSchema`, `createRealLanguageModel`, `createFakeLanguageModel` and its script types, `testConnection`, `UnusableSettingsError` and the report types, `resolveModelChoice`, `modelAddressLocked`, `approvedModelAddress`, `ModelSettings`, `ModelChoice`. |

The Co-learner uses `LanguageModel.analyse`, which sends the caller's JSON schema, makes one request with provider retries disabled and receives the turn's abort signal. It returns the structured output with reported input and output tokens. When invalid output carries usage metadata the adapter retains the counts and discards the invalid output. The DeepSeek request body carries a hashed student identifier for cache isolation, as required by ADR 0011.

The turn reads the singleton settings and constructs the Teacher model and, when selected, the Co-learner model. Both use the same provider connection settings and student cache identity. Shared mode uses one client.

## Bounded structured calls

`analyse` also accepts an optional output limit, a positive integer no greater than its existing 2,048-token
default. Existing Co-learner calls retain that default. Teacher research supplies 512, keeps provider retries at
zero and passes the phase abort signal. Structured calls still return their own usage rather than counting it in
the provider's teaching accumulator: `agents/create-agents.ts` combines research usage with Teacher usage once.
The language-model component gains no dependency on research or any agent schema.

## Verified imports


- Runtime: as in the diagram. `language-model.ts` has only a type import (`zod`). Nothing here imports from `agents`.
- Runtime importers, through `index.ts`: `agents/configured-agents.ts` (`resolveModelChoice`, `modelAddressLocked`, `createRealLanguageModel`), `admin/` (`resolveModelChoice`, `modelAddressLocked`, `testConnection`, `UnusableSettingsError`), `interviewer/configured-interviewer.ts` (`createRealLanguageModel`, `resolveModelChoice`), `interview/production-interview.ts` (`modelAddressLocked`), `assistant/configured-assistant.ts` (`createRealLanguageModel`, `resolveModelChoice`), `api/lecturer/assistant.post.ts` (`modelAddressLocked`).
- Type-only importers: `agents/create-agents.ts` (`LanguageModel`), `storage/model-settings-store.ts` and `storage/supabase-model-settings-store.ts` (`ModelSettings`), `admin/` (`ConnectionReport`).
- Packages: `ai`, `zod`, `@ai-sdk/openai-compatible`.
- Tests: `model-choice.test.ts`, `real-language-model.test.ts`, `fake-language-model.test.ts` and `connection-test.test.ts`, all through `server/language-model`. `real-language-model.test.ts` calls `proposeMove` and `proposeWithTools` directly with the agents' `proposalSchema`, with no agent in front of it, over a stubbed `fetch`, and also drives a turn through `handleTurn` to check what the student sees when the Teacher's tool call is valid or breaks the schema. `connection-test.test.ts` stubs the same `fetch` and reads only the report.

## Notes

- There are two fakes at two seams, and they are not the same thing: `createFakeLanguageModel` here scripts the model's answers and sees the instructions and the prompt, while `createFakeAgents` in [`agents`](06-agents.md) scripts the Teacher and records its contexts.
- The step cap of `proposeWithTools` is a bound, not the usual ending: with the proposal tool the only tool on offer and `tool_choice` required, a call of it ends the loop at one step, and a model that answers in words instead fails at once (under `tool_choice` auto, words end the loop with no move, reported as `stopped`). It bounds the Teacher's loop now that [`agents`](06-agents.md) gives it its own tools ([agent-tools](13-agent-tools.md)), and `fake-language-model.ts` is where it is rehearsed.
- Because `admin/` imports `resolveModelChoice` and `testConnection` through `index.ts`, loading the admin handler also loads the real client and the AI SDK.
- The schema is a parameter, not a definition here, so adding a move changes only `agents/moves.ts`. The component imports nothing from `agents`, at runtime or as a type: the connection test's probe schema has the shape of a proposal but names no move.
