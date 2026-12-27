# C4 Level 1: System Context

> [C4 index](README.md) / Level 1: Context

The Verifiable Co-Learner is a web application in which first-year students learn Python
with a Teacher agent. A deterministic VerifyShield rules on every move
the Teacher proposes before the student sees any text.

Terms follow `CONTEXT.md` (Student, Administrator, VerifyShield, Move, Decision log).

How to read the diagrams in `docs/c4/`: blue is code in this repo, grey is another part of this
repo, brown is an external system, teal is a database. Box colours are fixed so they stay readable
in light and dark themes; arrow labels follow the theme.

```mermaid
flowchart TB
  classDef person fill:#0b3d73,stroke:#082b52,color:#ffffff
  classDef system fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef ext fill:#8a5a00,stroke:#5c3c00,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  student(["<b>Student</b><br/>First-year learner"]):::person
  owner(["<b>Administrator</b><br/>Reviews decisions,<br/>sets model and shield"]):::person
  lecturer(["<b>Lecturer</b><br/>Views enrollment and course<br/>history, unlocks Interviews"]):::person

  app["<b>Verifiable Co-Learner</b><br/>Python course with a Teacher<br/>inside a VerifyShield"]:::system

  supabase["<b>Supabase</b><br/>Postgres database and Auth"]:::ext
  llm["<b>LLM provider</b><br/>OpenAI-compatible API<br/>DeepSeek by default"]:::ext
  cdn["<b>jsDelivr CDN</b><br/>Serves the Pyodide runtime"]:::ext

  student -->|"Studies and chats in<br/>HTTPS"| app
  owner -->|"Reviews decisions and<br/>configures in, HTTPS"| app
  lecturer -->|"Views and writes owned<br/>courses, HTTPS"| app
  app -->|"Stores data in and<br/>signs users in with"| supabase
  app -->|"Requests moves, message text,<br/>Interview questions and<br/>course-writing help from"| llm
  app -->|"Downloads Pyodide from"| cdn
```

## Elements

| Element | Type | Notes |
|---|---|---|
| Student | Person | Signs in with Supabase Auth to study and practise. |
| Administrator | Person | Identified by email against the `adminEmails` setting. Sees decisions and settings, never a student's code. |
| Lecturer | Person | Identified by the `LECTURER_EMAILS` list. Sees enrollment counts and course history for owned courses, unlocks a student's Interview and reads its log and analysis. Writes the course, with help from the Assistant agent, whose model calls carry the draft and no student data. |
| Verifiable Co-Learner | System | The system in scope. Detailed in [02-containers.md](02-containers.md). |
| Supabase | External system | Hosts Postgres (schema in `supabase/migrations/`) and Supabase Auth. |
| LLM provider | External system | Configured by env (`NUXT_MODEL_*`) or by the administrator on `/admin`. |
| jsDelivr CDN | External system | `web/app/python/browser-worker.mjs` loads Pyodide from `https://cdn.jsdelivr.net/pyodide/v<version>/full/`. Without it the student's browser cannot run or check Python. |

## Out of scope for this diagram

- Deployment: see [04-deployment.md](04-deployment.md). The deployed server checks a submission by invoking the sandbox Lambda function in Sydney (`ap-southeast-2`). A developer machine with no function name still runs the image locally.
- Developer tooling (Supabase MCP server, Claude Code skills).
- Fonts (Inter, JetBrains Mono are named in `main.css`): whether they are fetched from an external host was not verified.
