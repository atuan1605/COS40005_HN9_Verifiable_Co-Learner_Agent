# Component: assistant

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

The **Assistant** agent (ADR 0030). It helps a lecturer write their course: it answers questions about the Course
draft, proposes **Suggested edits** and looks for suggestions. It keeps nothing, reads no store and nothing about a
student, and does not pass the VerifyShield. It is imported only through `index.ts`.

`POST /api/lecturer/assistant` reaches it through `handleAssistant` ([lecturer](10-lecturer.md)).

## Interface

| Export | What it is for |
|---|---|
| `createConfiguredAssistant(settings, options)` | The Assistant on the administrator's model settings. In per-agent mode it has its own model name, and uses the Teacher's while that is blank. |
| `createAssistant(languageModel)` | The same over a given model, for tests. |
| `chat(...)` | One structured call, 60 seconds, at most 2,048 output tokens: the answer, up to three Suggested edits and how many were left out. |
| `scan(...)` | The suggestions for one module, at most twenty, each pointing at an item the module has. |
| `parseAssistantRequest(body)` | The request as the Course editor sends it (`shared/assistant.ts`), or null. Every list and text is bounded, and the whole request is at most 300,000 characters. A draft's empty fields are accepted. |

Both calls return the value, or null for a failure, a timeout or a reply that cannot be read, with the tokens reported.

## What an edit may do

The model names each change by item (`edits.ts`). The server fills in `before` from the module it was sent and keeps
the ids; it gives a new exercise none. A change is left out, and counted, when it:

- breaks the course spec's shape (the [course](04-course.md) schemas), or changes a block between text and code;
- names an item the module does not have, or changes an id;
- reaches past one existing module's text and code blocks, quiz questions, exercises, hints, name, summary and keywords;
- would remove a module's last block, or leave fewer than three exercises after the other removals in the reply;
- comes after the third edit, or while no module is open.

## What the model reads

The open module as it is on screen, reference solutions and quiz keys included, and the name, summary and keywords of
every module, all wrapped as data. For a chat, also the newest messages of the conversation. No student data is in the
request the server takes, so none can reach the prompt.

## Imports

- `course` (`exerciseSchema`, `quizQuestionSchema`, `materialBlockSchema`), `language-model`
  (`createRealLanguageModel`, `resolveModelChoice`), `bounded-call`, `shared/assistant`. `zod`.
- Imported by `lecturer/handle-assistant.ts` and `api/lecturer/assistant.post.ts`.
- Tests: `tests/assistant/assistant-handler.test.ts`, through the handler with a scripted model.
