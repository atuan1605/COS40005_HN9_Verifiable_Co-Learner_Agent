# Component: interview

> [C4 index](../../README.md) / Level 3: Components / Turn and admin server

The rules of **InterOn** (ADR 0027, terms in `CONTEXT.md`): who may start an Interview and until when, how one
ends, its log, and who reads its analysis. The questions and the analysis come from the
[interviewer](23-interviewer.md); this component never calls a model itself. It is imported only through `index.ts`.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef db fill:#0f766e,stroke:#0a4f4a,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  routes["<b>routes</b>"]:::comp
  interview["<b>interview</b>"]:::comp
  interviewer["<b>interviewer</b>"]:::comp
  lecturer["<b>lecturer</b>"]:::comp
  review["<b>staff-review</b>"]:::comp
  store["<b>storage</b><br/>InterviewStore"]:::comp
  db[("<b>Postgres</b><br/>interviews, interview_turns,<br/>interview_locks, interview_settings")]:::db

  routes --> interview
  routes -->|"writes the analysis with"| interviewer
  interview -->|"isLecturer"| lecturer
  interview -->|"reviewAccess"| review
  interview -.->|"type: InterviewStore"| store
  store --> db
```

## Files

| File | Responsibility (from the code) |
|---|---|
| `lock-state.ts` | `interviewState`: locked, unlocked, in progress or missed, from the Start window and whether an Interview is open. |
| `settle.ts` | `settleInterview`, `settledInterviews`: an open Interview older than 24 hours is ended as abandoned when it is next read. There is no scheduled job, so every reader goes through these. |
| `analysis.ts` | `startAnalysis` claims an Interview's analysis so that it is written once, and hands the writing to work deferred after the response. `startPendingAnalyses` does so for every ended Interview still waiting. |
| `interview-log.ts` | The log a reader sees, without the analysis. |
| `handle-lecturer-interviews.ts` | The owning lecturer's locks: read, unlock (some students or all, 1 to 1440 minutes), lock (ends an open Interview), and the number of questions (3 to 15). |
| `handle-staff-interviews.ts` | One student's Interviews on the Staff review. Each reading is written to the staff access log first. Only the owning lecturer is sent the analysis or its status, and only they may ask for a failed one again; an administrator gets the log alone. |

## Rules

- One unlock is one Interview: starting uses the unlock up. The Start window limits only the start.
- An Interview is never evidence. It changes no mastery, unlock or learning plan, and takes none of the student's daily turns.
- An Interview with no answer gets no analysis.
- The student's own view carries no analysis and no sign that there is one.
