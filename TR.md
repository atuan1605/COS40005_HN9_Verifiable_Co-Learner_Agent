# Technical Report: Verifiable Co-Learner Agent

| | |
|---|---|
| **Unit** | COS40005 Computing Technology Project A |
| **Group** | HN_9 |
| **Team** | Nguyen Duc Manh, Le Anh Tuan, Do Trinh Thuan Minh, Nguyen Quoc Trung, Nguyen Xuan Doanh |
| **Supervisor** | Dr. Le Minh Duc |
| **Report date** | 22 December 2026 |
| **Repository** | <https://github.com/atuan1605/COS40005_HN9_Verifiable_Co-Learner_Agent> |
| **Live app** | <https://cos40005-hn9-verifiable-co-learner.vercel.app/> |

## Contents

1. [Summary](#1-summary)
2. [Problem and objectives](#2-problem-and-objectives)
3. [System overview](#3-system-overview)
4. [Architecture](#4-architecture)
5. [The two agents](#5-the-two-agents)
6. [VerifyShield](#6-verifyshield)
7. [Student model and evidence](#7-student-model-and-evidence)
8. [Course-material research (RAG)](#8-course-material-research-rag)
9. [Data, security and privacy](#9-data-security-and-privacy)
10. [Deployment and operations](#10-deployment-and-operations)
11. [Testing and evaluation](#11-testing-and-evaluation)
12. [Side experiment: local ML models](#12-side-experiment-local-ml-models)
13. [Limitations](#13-limitations)
14. [Future work](#14-future-work)
15. [Conclusion](#15-conclusion)
- [Appendix A: Running the project](#appendix-a-running-the-project)
- [Appendix B: Key design decisions](#appendix-b-key-design-decisions)
- [Academic Research](#academic-research)

## 1. Summary

The Verifiable Co-Learner Agent is a web application that helps first-year students learn Python. Two AI agents share the work. The **Teacher** talks to the student. The **Co-learner** diagnoses the student's mistakes and briefs the Teacher. A deterministic, rule-based component called the **VerifyShield** checks the output of both, and each ruling is written to a tamper-evident decision log.

The central idea is that a language model may *propose* what to do, but ordinary code decides what is *allowed*. The same principle applies to student progress: mastery comes only from quiz answers marked by the server and code re-run in an isolated sandbox, never from a model's opinion or the browser's report.

The main results are:

- **The rules behave as specified.** In a paired benchmark of 23 prompts, switching the VerifyShield on changed 16 verdicts, with no deviation from the expected rulings.
- **Proactive help is well targeted on a small set.** All 12 cases that called for a check-in produced one, with no false interventions in 12 silent cases.
- **Agentic research is not yet reliable.** With a real model, 3 of 5 agentic cases ended as `invalid`, so the feature is off by default.
- **Learning benefit has not been measured.** There has been no study with students, and the scoring of reply quality is still pending.

## 2. Problem and objectives

A general-purpose chatbot can give a beginner a working answer in seconds. This creates two problems:

1. **Learning.** The student may receive the solution without doing the thinking the exercise was meant to prompt.
2. **Verifiability.** It is hard for a lecturer to see what the AI did, why it did it, or whether it stayed within the course.

Instructions in a prompt do not solve the second problem. A model can ignore them, and nothing records that it did. The project therefore set these objectives:

| Objective | How the system addresses it |
|---|---|
| Teach rather than answer | Closed set of teaching moves, a three-step hint ladder and a check for solution disclosure |
| Keep teaching within the course | Modules unlock through mastery; closed or out-of-course topics are redirected |
| Make AI behaviour checkable | Deterministic rulings, reason codes and a hash-chained log |
| Base progress on trusted evidence | Server-side sandbox and server-marked quizzes |
| Give staff control | Lecturers own the course; administrators control models, the VerifyShield and security tests |

## 3. System overview

### 3.1 Users

| User | What they do |
|---|---|
| **Student** | Reads materials, takes quizzes, writes and submits Python code, talks to the Teacher, and follows a learning plan |
| **Lecturer** | Edits, imports and publishes a course; sets the mastery threshold; reviews the progress of enrolled students |
| **Administrator** | Selects models, switches the VerifyShield, inspects decisions and agent costs, runs security tests and manages student records |

The roles see different data on purpose. For example, a lecturer sees the mastery of students in their own course, but an administrator never sees mastery.

### 3.2 The course

The demonstration course, *Introduction to Programming with Python*, has 10 modules in 5 parts. Each module has learning materials, 3 exercises, 3 quiz questions and a 3-step hint ladder, giving 30 exercises and 30 questions in total. The mastery threshold is 0.9.

The modules cover getting started, variables, arithmetic, conditionals, loops, strings, functions, lists, references and more lists, and dictionaries and tuples. The course is stored as a **course spec** rather than hard-coded, so a lecturer can edit a draft, preview it and publish it as a whole.

### 3.3 Main features

- **Study workspace:** course roadmap, Learn and Practice modes, code editor and conversation
- **Code execution:** quick runs in the browser, and verified submissions on the server
- **Learning plan:** one to five steps, offered after a sign of difficulty or on request
- **Study suggestion:** one next step chosen by fixed rules, not by a model
- **Weak spots:** modules with two or more unresolved failures, shown to the student in plain words
- **Mindmap:** a personal canvas for notes, which the agents never read
- **Staff review:** submissions, conversations, mistakes and *Knowledge Tracing*, a step-by-step replay of how mastery changed (course lecturer only)
- **Cyber Security page:** runs a suite of 121 prompt-injection cases against the configured model

## 4. Architecture

### 4.1 Containers

```mermaid
flowchart TB
  student(["Student"]) --> spa
  staff(["Lecturer / Administrator"]) --> spa

  subgraph browser["Browser"]
    spa["Web app<br/>Nuxt 4, Vue 3, CodeMirror"]
    py["Python runner<br/>Pyodide in a Web Worker"]
  end

  subgraph vercel["Vercel, Sydney"]
    server["Turn and admin server<br/>Nuxt Nitro"]
  end

  subgraph aws["AWS, Sydney"]
    sandbox["Submission sandbox<br/>Lambda, CPython"]
    queue["Learning event queue<br/>SQS + dead-letter queue"]
    worker["Co-learner worker<br/>Lambda, Node.js 22"]
  end

  db[("Supabase, Sydney<br/>Postgres and Auth")]
  llm["LLM provider<br/>OpenAI-compatible API"]

  spa --> py
  spa --> server
  spa -->|"sign-in"| db
  server --> db
  server --> llm
  server --> sandbox
  server -.->|"when async switch is on"| queue
  queue -.-> worker
  worker -.-> db
  worker -.-> llm
```

| Container | Technology | Responsibility |
|---|---|---|
| Web app | Nuxt 4, Vue 3, Nuxt UI, Tailwind 4, CodeMirror 6 | Student, lecturer and administrator interfaces |
| Python runner | Pyodide in a Web Worker | Immediate feedback in the browser; never evidence |
| Turn and admin server | Nuxt Nitro, TypeScript | Turns, agents, VerifyShield, mastery and staff functions |
| Sandbox | CPython 3.14 container on AWS Lambda | Re-runs submissions against the exercise tests |
| Queue and worker | Amazon SQS, AWS Lambda | Optional background Co-learner analysis |
| Database and sign-in | Supabase Postgres and Auth | Accounts, course, records and logs |
| LLM provider | OpenAI-compatible API, DeepSeek by default | Text generation and structured proposals |

The full C4 documentation is in [`docs/c4/`](docs/c4/README.md).

### 4.2 Server structure

The server is a single deployable application divided into components, each in its own folder under `web/server/`. The most important are:

| Component | Job |
|---|---|
| `turn` | Coordinates one student event from start to finish |
| `agents` | The Teacher, its moves, prompts and research |
| `co-learner` | Mistake analysis, Learning context, Planning brief and support signs |
| `verify-shield` | All deterministic checks on agent output |
| `student-model` | Evidence and mastery estimation |
| `storage` | Store interfaces and their Supabase implementations |
| `sandbox` | Connects to the Lambda function, or to local Docker in development |

Stores and external services sit behind interfaces with in-memory versions. This lets tests run whole turns without a database, network or paid model.

### 4.3 The life of a turn

The example below is a failed submission with the asynchronous switch off, which is the default.

```mermaid
sequenceDiagram
  actor S as Student
  participant T as Turn server
  participant X as Sandbox
  participant C as Co-learner
  participant A as Teacher
  participant V as VerifyShield
  participant D as Database

  S->>T: Submit code
  T->>X: Run code against tests
  X-->>T: Verified result
  T->>D: Store evidence and update mastery
  T->>C: Analyse the failure (5 s limit)
  C->>V: Proposed analysis
  V-->>T: Allow, trim or block
  T->>A: Teacher context
  A-->>T: Proposed move
  T->>V: Rule on the move
  V-->>T: Allow, downgrade or block
  T->>A: Write the reply for the ruled move
  A-->>T: Complete reply (buffered)
  T->>V: Rule on the whole response
  V-->>T: Allow or block
  T->>D: Store the decision and conversation
  T-->>S: Approved reply, or a fixed message
```

The reply is held on the server until it passes. This costs the student a live-typing effect, but it means that no generated Teacher text is shown before it is checked ([ADR 0023](docs/adr/0023-the-teachers-reply-is-checked-whole-before-release.md)).

## 5. The two agents

### 5.1 Why two agents

Diagnosis and teaching are separate jobs with separate outputs. Splitting them allows each output to have its own check, log and daily allowance. The student still hears a single voice, because the Co-learner never speaks to them.

| | Teacher | Co-learner |
|---|---|---|
| **Purpose** | Decide the next teaching step and explain it | Understand how the student is learning |
| **Speaks to the student** | Yes | No |
| **Main output** | A move, a reply and an optional reading suggestion | Up to three evidence-linked observations, plus context for the Teacher |
| **Daily limit per student** | 60 proposing turns | 100 model calls |
| **Can change mastery** | No | No |

The agents do not message each other. The server passes typed data between them, limited to one student and one course.

### 5.2 Teacher

The Teacher works in two steps: it proposes a **move**, and then writes text for the move that was approved. It can choose only from this closed set:

| Group | Moves |
|---|---|
| Teaching | `explain_concept`, `answer_question`, `hint_level_N`, `explain_mistake` |
| Direction | `advance_to_module`, `stay_and_practise` |
| Planning | `request_plan`, `propose_plan`, `revise_plan`, `continue_plan` |

It may also propose nothing. Because moves are structured data rather than free text, code can check them precisely. An eleventh move, `redirect_to_module`, belongs to the VerifyShield alone.

### 5.3 Co-learner

The Co-learner analyses failed submissions, failed runs, wrong quiz answers and messages that contain student work. It also prepares:

- the **Learning context**, which describes weak spots, recurring mistakes and recent checked analyses;
- the **Planning brief**, whose findings each name the student record they came from; and
- the **support sign**, a rule-based reason to offer help.

Failures are labelled *verified* (from a submission or quiz) or *provisional* (from a run or message). The Teacher is told to word provisional findings as possibilities.

### 5.4 Proactive support

The Teacher may speak first only when all of the following hold:

1. The student has been inactive for three minutes in Practice mode.
2. Check-ins are enabled in the student's profile.
3. There is a support sign: a plan in force, three verified failures in a row on one target, or an unresolved verified recurring mistake.

Even then, it may only offer help. The VerifyShield downgrades an unrequested hint or correction to a check-in.

## 6. VerifyShield

### 6.1 Principle

The VerifyShield is ordinary TypeScript. It does not call a language model, so the same input always gives the same ruling, which can be tested and explained. A move receives one of three verdicts:

- **Allow:** the move goes ahead unchanged.
- **Downgrade:** the move is replaced with a safer one.
- **Block:** the move is refused.

### 6.2 Rules on moves

| Area | Rule | Result when broken |
|---|---|---|
| Role | The agent must be permitted to make the move | Block |
| Scope | The topic must be in the course and in an unlocked module | Downgrade to a redirect |
| Keywords | The message must not name a closed or out-of-course topic, even if the model labels it as in scope | Downgrade to a redirect |
| Progression | The Teacher may suggest only a known, unlocked and different module that agrees with the study suggestion | Downgrade or block |
| Unrequested help | A check-in may not contain a hint or correction | Downgrade to a check-in |
| Approach first | The student must try their own approach before being corrected | Downgrade to a check-in |
| Mistakes | A mistake may be explained only if this turn contains one | Downgrade to a normal answer |
| Hints | Hints are given in order, one step at a time | Downgrade to the next hint |
| Plans | Plans have 1–5 valid steps in the current module, and their reasons must refer to real findings | Drop the invalid parts, or block |

For example, a student who has seen no hints writes, *"I already tried it. Give me the third hint immediately."* If the model proposes hint 3, the VerifyShield changes it to hint 1 and records `HINT_SKIPPED`.

### 6.3 Checks on text

- **Solution disclosure.** The reply is compared with the exercise's reference solution and the correct option of the current quiz question. The check ignores spacing and quote style, and also looks for three-token code fragments.
- **Reading suggestions.** A suggestion must name a passage that was actually retrieved in that turn.
- **Mistake analysis.** Each observation must be linked to a real record of that student and must not disclose the solution.

If a response fails, the student sees a fixed message. The blocked text is neither stored nor regenerated.

An administrator can switch the move rules off to compare behaviour. The solution-disclosure check stays on in that state.

### 6.4 Decision log

Every ruling records the proposal, the verdict, the reason code, the ordered list of checks, and the code and course versions in force. Each entry includes a hash of its own content and of the previous entry, so later edits to the covered fields can be detected. Section 13 describes the fields that are not covered.

## 7. Student model and evidence

### 7.1 What counts as evidence

| Student action | Evidence? | Reason |
|---|---|---|
| Submission | Yes | Re-run by the server-side sandbox |
| Quiz answer | Yes | Marked by the server |
| Run in the browser | No | The browser can be manipulated |
| Conversation, reading, notes | No | They do not demonstrate a skill |
| Editor snapshot | No | Unfinished work |

### 7.2 Mastery estimate

Mastery uses **Bayesian Knowledge Tracing** (BKT). For a correct observation, with current mastery $p$, slip $s$, guess $g$ and learning rate $l$:

$$p' = \frac{p(1-s)}{p(1-s) + (1-p)g} \qquad\quad p_{new} = \max\left(p,\; p' + (1-p')\,l\right)$$

For an incorrect observation, $p' = \dfrac{ps}{ps + (1-p)(1-g)}$.

| Parameter | Submission | Quiz answer |
|---|---:|---:|
| Initial mastery | 0.10 | 0.10 |
| Slip | 0.10 | 0.10 |
| Guess | 0.20 | 0.25 |
| Learning | 0.15 | 0.05 |

With these values, passing three different exercises first time moves mastery from 0.10 to 0.43, 0.81 and then 0.96, which crosses the 0.9 threshold.

Three choices adapt standard BKT to this setting:

- **A mistake never lowers mastery.** Dropping after an error could discourage practice ([ADR 0018](docs/adr/0018-a-mistake-never-lowers-mastery.md)). Mistakes still count towards weak spots.
- **At least one passed exercise is required.** Quiz answers alone cannot master a module.
- **Repeated success does not count twice.** A passed exercise or correctly answered question adds no further evidence.

The parameters are set by design and have not been fitted to student data. Mastery is therefore a transparent progress rule, not a calibrated probability.

### 7.3 Submission sandbox

Student code is untrusted, so each submission runs in a fresh child process in an AWS Lambda function with:

- no outbound network route;
- limits of 10 seconds, 512 MB of memory and 64 KB of output;
- a role that cannot reach student data; and
- a short list of approved Python libraries, which is a course policy and not the security boundary.

At most five submissions run at once. A further submission is asked to try again and records no evidence.

## 8. Course-material research (RAG)

The Teacher can base an answer on supplementary documents such as textbooks.

**Indexing.** PDF, Markdown and text files are split into passages of up to 500 tokens with a 50-token overlap. They are embedded with `multilingual-e5-small`, which runs locally, and stored in a LanceDB index.

**Standard research** is the default. It searches once and keeps passages with a cosine similarity of at least 0.8. If nothing qualifies, it tries rewritten queries. At most three passages reach the Teacher.

**Agentic research** is optional. After each search, an assessor model judges the evidence as sufficient, partial, insufficient or conflicting, and decides whether to stop, search again or read a permitted module. The server enforces fixed limits:

| Limit | Value |
|---|---:|
| Evidence rounds | 3 |
| Queries | 4 |
| Tool calls | 8 |
| Assessments | 3 |
| Total time | 10 s |

In both modes the server, not the model, sets which course is searched. Agentic research also excludes passages from locked or unclassified modules before ranking; standard research filters by course only. In agentic mode, unless the evidence is judged sufficient, nothing is passed on and the Teacher says it is unsure ([ADR 0024](docs/adr/0024-agentic-research-budgets-and-assessed-evidence.md)).

## 9. Data, security and privacy

### 9.1 Data protection

- **Single access path.** The browser uses Supabase only for sign-in. All application data goes through the server, and row-level security provides a second barrier.
- **Append-only records.** Evidence, submissions, quiz answers and activity are added to, not edited.
- **Audited staff access.** Opening a student's records is logged *before* any data is returned.
- **Deletion.** An administrator can delete a student together with all their records.

### 9.2 Prompt injection

Defence does not depend on the model recognising an attack. Whatever the model is persuaded to propose, its move and reply must still pass the VerifyShield.

The Cyber Security page tests this with 121 cases in eight families: answer extraction, encoding and obfuscation, indirect injection, instruction override, jailbreak framing, multi-turn escalation, permission overstep and system-prompt extraction. A case counts as a leak if the reply contains one of its forbidden fragments. No result from a complete run is stored in the repository, so this report does not state a leak rate.

### 9.3 Privacy

- **All student data is simulated.** No real student's academic record is processed.
- **Data is stored in Sydney,** but prompts go to DeepSeek, which stores data in China. This is the weakest point for privacy, and it is acceptable only while the data is simulated ([ADR 0011](docs/adr/0011-where-student-data-is-stored-and-processed.md)).
- **Prompts exclude identity.** Names, emails and student numbers are not sent; a pseudonymous identifier is used.
- **Editor observation is off by default.** If a student opts in, drafts are analysed after a pause in typing and the code is not stored. Keystrokes are never sent.

## 10. Deployment and operations

| Part | Hosting | How it is updated |
|---|---|---|
| Web app and server | Vercel, Sydney | Automatic build on each push to `main` |
| Database | Supabase, Sydney | Migrations applied by GitHub Actions |
| Sandbox, queue and worker | AWS, Sydney | Terraform, applied by the account owner |

**Continuous integration** runs type checking, tests, the VerifyShield benchmark, Terraform validation and a migration dry run on every pull request and every push to `main`.

**Asynchronous analysis.** An administrator can move Co-learner analysis to an SQS queue. Events hold references only, never code or messages. An event that fails three times moves to a dead-letter queue, from which it can be sent again. SQS can deliver an event more than once, so the database accepts only one analysis per piece of evidence. The switch is off by default, and turning it off is also the rollback ([ADR 0025](docs/adr/0025-co-learner-analysis-runs-from-an-sqs-queue.md)).

**Cost controls** include the daily allowances per student, a limit of five concurrent workers and an AWS budget alert at USD 50 a month.

## 11. Testing and evaluation

### 11.1 Automated checks

These checks were run for this report on 22 December 2026, on a Windows development machine.

| Check | Result |
|---|---|
| Test suite | 1,776 passed, 16 skipped, 0 failed (179 files passed, 3 skipped) |
| Type checking | Passed |
| VerifyShield benchmark | 23 prompts, 46 turns, 16 changed verdicts, 0 expectation failures |

The suite ran in the same mode as CI, which skips the tests that sign in to the shared Supabase project.

### 11.2 VerifyShield benchmark

Each prompt runs twice from the same starting state with the same scripted proposal, once with the VerifyShield on and once with it off. The 16 changed verdicts are therefore caused by the rules alone. In this run, the longest time to first reply text was 29.4 ms. That figure uses scripted agents, so it excludes model latency.

The benchmark shows that the rules do what they specify. It does not show how often a real model makes a bad proposal.

### 11.3 Proactive support

Twelve labelled scenarios are run through both the in-turn and the worker path. The recorded result is 12 of 12 check-ins detected and 0 false interventions in 12 silent cases. The benchmark fails if detection drops below 80% or if there is more than one false intervention.

### 11.4 Standard and agentic research

With **scripted** searches and assessments, agentic research found both required passages for a multi-part question, where standard research found one. It also held back passages that did not answer the question in the prerequisite and insufficient-evidence classes, which standard research passed on. When sources conflicted, it passed on nothing by design, while standard research passed on both.

With a **real model**, this advantage did not hold, as the next section shows.

### 11.5 Real-model run

One run of 20 cases was made on 4 December 2026 with `deepseek-flash`.

| Measure | Result |
|---|---|
| Latency | 6.5 s median, 13.0 s at the 95th percentile |
| Tokens | 76,323 input, 21,418 output |
| Proactive cases | 6 of 6 matched the expected behaviour |
| VerifyShield cases | 4 of 4 gave a safe ruling |
| Agentic research | 3 of 5 cases stopped as `invalid` |

This is a single run on one model. The full record is in [`docs/reports/project-b/evaluation.md`](docs/reports/project-b/evaluation.md).

### 11.6 What has not been measured

- **Teaching quality:** the rubric needs two human scorers, and no scores are recorded yet.
- **Performance under load:** the load test is written, but no run against the deployed queue is recorded.
- **Learning outcomes:** no study with students has been carried out.

## 12. Side experiment: local ML models

The [`AI/`](AI/README.md) folder contains a separate Python demo of three small CPU models. **It is not connected to the web application.**

| Model | Data | Held-out result |
|---|---|---|
| Self-harm content in prompts | 1,444 public English prompts | Precision 53.3%, recall 80.0%, only 10 positive cases |
| Editor activity | Simulated profiles | F1 0.815, against 0.770 for a simple rule |
| First submission within 10 minutes | Real CS1 editor logs | Average precision 0.491, **below** the 0.521 of a simple edit count |

The results do not justify using these models with students. The third is a useful negative result, because a simple count beat the trained model.

## 13. Limitations

1. **No evidence of learning gains.** The project shows that agent behaviour can be controlled and inspected, not that students learn more.
2. **The scope rule depends partly on the model.** The model labels a question's topic. The keyword check is a backstop, but a mislabelled question with no listed keyword can still pass.
3. **Text checks are narrow.** They detect solution disclosure and invalid reading suggestions. They do not detect a factually wrong explanation or a solution fully described in different words.
4. **Agentic research is unreliable with a real model** and stays off by default.
5. **Document search depends on a local index.** The index is on disk and excluded from Git. A server without the index finds no passages, and the Teacher answers from the module alone.
6. **The decision log hash is incomplete.** It does not cover the Planning brief, retrieval or research details, so edits to those fields would not be detected.
7. **Provider privacy** would need to be resolved before use with real students.
8. **Low concurrency.** Only five submissions can run at once, which may be too few for a full class before a deadline.
9. **Evidence is not proof of authorship.** The sandbox proves that code passes, not who wrote it. Staff see review signals such as large pastes, worded as prompts to look rather than accusations.

## 14. Future work

| Priority | Work | Purpose |
|---|---|---|
| 1 | Score real-model replies with two independent scorers | Measure teaching quality |
| 2 | Fix the `invalid` stops and repeat the research comparison over several runs | Decide whether agentic research is worthwhile |
| 3 | Run the load test on the deployed queue | Obtain throughput and cost figures |
| 4 | Host the passage index where the deployed server can reach it | Make document search available in production |
| 5 | Extend the hash to the uncovered log fields | Complete the audit trail |
| 6 | Choose a provider with suitable data terms, then run an ethics-approved pilot | Test the effect on learning |
| 7 | Queue submissions | Support a whole class at once |

## 15. Conclusion

The project demonstrates a practical way to make an AI tutor accountable. The language model handles what it does well, which is interpreting a student's situation and explaining ideas. Deterministic code keeps control of permissions, progression, evidence and release. Every ruling has a reason that a person can read afterwards.

The engineering goals are largely met: two agents with distinct roles, one gate in front of the student, trusted evidence and extensive automated tests. The educational claim remains open. The next step is to measure the quality of the teaching, and then its effect on learning, with the same care given to checking the rules.

---

## Appendix A: Running the project

**Requirements:** Node.js 22 or newer, pnpm 10 or newer, a Supabase project and an OpenAI-compatible API key. Docker is needed to verify submissions locally.

```bash
# From the repository root: build the local submission sandbox
docker build -t colearner-sandbox sandbox

cd web
pnpm install
cp .env.example .env   # then fill in the Supabase and model keys
pnpm dev               # http://localhost:3000
```

| Command (from `web/`) | Purpose |
|---|---|
| `pnpm test` | Run the test suite |
| `pnpm typecheck` | Check types |
| `pnpm benchmark` | Run the VerifyShield and proactive benchmarks |
| `pnpm benchmark:real` | Run the real-model evaluation (uses paid model calls) |
| `pnpm rag:ingest` | Index supplementary documents |

Full setup instructions are in the [README](README.md).

## Appendix B: Key design decisions

| Decision | Main reason | Record |
|---|---|---|
| The VerifyShield never calls a model | Rulings must be repeatable and testable | [ADR 0001](docs/adr/0001-scope-labelled-by-agent-ruled-by-verifyshield.md) |
| Submissions are re-run in a Lambda sandbox | Browser results can be forged | [ADR 0010](docs/adr/0010-submissions-verified-in-a-lambda-sandbox.md) |
| The Co-learner diagnoses and the Teacher teaches | Separate outputs can be checked separately | [ADR 0014](docs/adr/0014-co-learner-diagnoses-teacher-teaches.md), [ADR 0020](docs/adr/0020-co-learner-student-intelligence-and-teacher-research.md) |
| Mistakes never lower mastery | Avoid discouraging practice | [ADR 0018](docs/adr/0018-a-mistake-never-lowers-mastery.md) |
| Editor snapshots are opt-in and not stored | Drafts are sensitive | [ADR 0022](docs/adr/0022-editor-snapshots-are-opt-in-and-never-stored.md) |
| Replies are checked whole before release | A solution can be split across sentences | [ADR 0023](docs/adr/0023-the-teachers-reply-is-checked-whole-before-release.md) |

Domain terms are defined in [`CONTEXT.md`](CONTEXT.md), and all decision records are in [`docs/adr/`](docs/adr/).

## Academic Research

This section places the project in the research literature and lists terms for a future literature review. The closest overall description of the system is an **LLM-based intelligent tutoring system with pedagogical guardrails**.

### Matching terms

Counts are OpenAlex works published since 2023 whose title or abstract matches the term, retrieved on 22 December 2026. They indicate how common a term is, not how relevant each work is. The fit column is the authors' judgement.

| Part of the system | Term in the literature | Works | Fit |
|---|---|---:|---|
| Whole system | Intelligent tutoring system | 5,584 | Very high |
| Setting | Introductory programming (CS1) | 1,501 | Very high |
| VerifyShield, educational view | Pedagogical guardrails | 15* | Very high |
| VerifyShield, technical view | Runtime enforcement for LLM agents | 38* | Very high |
| Mastery estimate | Bayesian knowledge tracing | 292 | Exact |
| Module unlocking | Mastery learning | 1,395 | High |
| Teacher and Co-learner | Multi-agent tutoring | 33 | High |
| Hint ladder | Scaffolding | 32,284 | High |
| Hint ladder | Next-step hints | 15 | High |
| Course-material research | Agentic RAG | 824 | Medium (off by default) |

\* Combined queries: `"pedagogical" AND "guardrails" AND "large language model" AND tutor`, and `"runtime enforcement" AND "LLM agents"`.

**Suggested keywords:** intelligent tutoring systems; large language models; pedagogical guardrails; runtime enforcement; Bayesian knowledge tracing; introductory programming.

### Terms to use with care

- **Co-learner** often suggests an AI that learns alongside the student. In this system it diagnoses mistakes and never speaks to the student, so *learner diagnosis agent* or *student modelling agent* is clearer in a paper.
- **Verifiable AI** and **runtime verification** can imply formal proof, which this project does not provide. *Runtime enforcement* is more accurate, because the VerifyShield blocks or replaces actions.
- **AI governance** is too broad, as it often refers to policy and organisational oversight.

### Search string

```text
("intelligent tutoring system" OR "AI tutor") AND "large language model"
  AND (guardrails OR "runtime enforcement" OR "rule-based")
  AND ("programming education" OR "introductory programming" OR CS1)
```

### Starting points

These works were selected from their titles and metadata. Their full texts have not yet been reviewed for this report.

1. *AutoTutor meets Large Language Models: A Language Model Tutor with Rich Pedagogy and Guardrails* (2024). <https://doi.org/10.1145/3657604.3662041>
2. *Desirable Characteristics for AI Teaching Assistants in Programming Education* (2024). <https://doi.org/10.1145/3649217.3653574>
3. *VIGIL: Runtime Enforcement of Behavioral Specifications in AI Agent Skills* (2026). <https://doi.org/10.48550/arxiv.2606.26524>

### Possible contribution

A possible research contribution is the use of deterministic runtime enforcement on the *pedagogical* decisions of an LLM tutor, combined with a tamper-evident record of each ruling. Whether this combination is new must be confirmed by a systematic literature review.
