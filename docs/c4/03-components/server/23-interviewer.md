# Component: interviewer

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

The **Interviewer** agent (ADR 0027). It asks the questions of an **Interview**, one at a time and each deeper than
the last (what, why, what if, a new use), and afterwards describes the answers for the lecturer. It never says
whether an answer is right, teaches, hints or grades. It is imported only through `index.ts`.

## Interface

| Export | What it is for |
|---|---|
| `createConfiguredInterviewer(settings, options)` | The Interviewer on the administrator's model settings. In per-agent mode it has its own model name, and uses the Teacher's while that is blank. |
| `createInterviewer(languageModel, options?)` | The same over a given model, for tests and OffEval. |
| `askQuestion(...)` | The next question, with its module and the rulings behind it. A refused or failed call is made once more, 15 seconds each; after that a prepared question from the course is used, so an Interview never stops on a model failure. |
| `writeAnalysis(...)` | The analysis of an ended Interview, or null when none passed its checks. One call of up to 60 seconds. |

## Checks

Both outputs are ruled by the [verify-shield](03-verify-shield.md) (`check-interview-question.ts`,
`check-interview-analysis.ts`), whatever the administrator's switch says. Each ruling becomes one decision of the agent
`interviewer` in the hashed decision log.

- **Question**: one question only, no judgement of an answer, no reference solution, and a module of the course.
- **Analysis**: every statement about the student quotes an answer word for word; a score, level, pass or
  recommendation is removed. With no quoted statement left, the analysis is blocked.

The judgement and grade checks match English wording, so an unusual phrasing can pass them. The prompts forbid the same things.

## What the model reads

The whole course, the student's module states, their Submissions' code and the Interview so far. The student's words and
code are wrapped as data. It is not given mastery, weak spots or the conversation with the Teacher.
