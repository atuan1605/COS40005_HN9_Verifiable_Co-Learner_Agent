# Co-Learner Architecture Improvements

**Project:** Verifiable Co-Learner Agent — Project B  
**Date:** 3 December 2026  
**Status:** Proposed target architecture for design review; not an approved implementation specification.

## 1. Problem and objective

The current architecture described in the design discussion has overlapping responsibilities. Co-Learner analyses evidence and supplies optional context, but Teacher can still inspect much of the same raw evidence and teach without it. Research is currently associated with Co-Learner, although Teacher decides what knowledge is needed. VerifyShield is invoked at multiple points (analysis, teaching move, and citations), rather than validating the complete student-facing response at one final boundary. Co-Learner also does not observe editor drafts before a Run or Submit event.

The redesign should establish meaningful, independently testable business responsibilities, enable proactive learning support, introduce genuine Agentic RAG alongside existing RAG, and reduce unnecessary model calls while preserving evidence integrity, privacy, and pedagogical safety.

## 2. Target architecture

```mermaid
flowchart TD
    S[Student workspace] --> E[Learning events and meaningful editor snapshots]
    E --> C[Co-Learner: Student Intelligence]
    C --> L[(Student Learning State)]
    C --> I[Intervention recommendation]
    S -->|Question or teaching request| T[Teacher: Teaching and Knowledge Intelligence]
    I --> T
    L -->|Learning Context Package| T
    T --> R{Retrieval mode}
    R -->|No retrieval needed| G[Generate teaching response package]
    R -->|Simple knowledge need| D[Standard RAG]
    R -->|Complex or insufficient evidence| A[Agentic RAG]
    D --> K[(Authorized course materials)]
    A --> K
    D --> G
    A --> G
    G --> V[VerifyShield: Single final output gate]
    V -->|Approved response| O[Student]
    V -->|Blocked or unavailable| F[Prevalidated safe fallback or no output]
    V -->|Approved action| X[Authorized action executor]
```

The diagram is conceptual. The interactive request path and asynchronous event path must be separated so that Teacher does not wait for unrelated queued work. Co-Learner may process events without invoking Teacher or VerifyShield.

## 3. Responsibility and ownership boundaries

| Capability | Co-Learner | Teacher | VerifyShield |
|---|---|---|---|
| Editor observation and learning events | Own | No independent analysis | No |
| Behaviour, misconceptions, weak spots | Own | Consume context | Validate student-facing claims |
| Learning patterns and BKT/mastery | Own domain responsibility | Read | No mastery updates |
| Student Learning State | Maintain via authorized services | Read | Read evidence needed for validation |
| Intervention recommendation | Recommend | Decide whether/how to teach | Validate proposed response/action |
| Course material research, retrieval and query rewriting | No | Own | Validate grounding/citations |
| Standard RAG and Agentic RAG | No | Own | No research orchestration |
| Teaching move, hint and explanation | No | Propose/generate | Validate |
| Learning plan creation/update | Supply student findings | Propose pedagogical changes | Validate before authorized execution |
| Student-facing communication | No | Generate | Release only approved output |

Ownership means a domain boundary, not unrestricted agent/database permissions. Deterministic algorithms and authorized services should perform state mutations. Teacher should not rerun Co-Learner analysis on raw editor history or submissions; it still receives the student's current question, permitted module content, conversation context and bounded relevant evidence summaries. VerifyShield needs independently resolvable evidence and policies to validate claims, not merely Teacher's assertions.

## 4. Co-Learner — Student Intelligence

### Inputs and triggers

- Observe editor changes through meaningful snapshots after a typing pause, not raw keystrokes. Skip unchanged snapshots and stale events.
- Observe exercise/module changes, Run, Submit, quiz results, chat containing student work, inactivity, and learning progress.
- Update state after relevant events even when Teacher is not running. Do not invoke an LLM for every keystroke or snapshot; use deterministic checks and call the model selectively for meaningful diagnosis.
- Separate provisional observations (drafts, browser Run results, inferred misunderstandings) from verified evidence (e.g. server sandbox results and authorized quiz evaluation). Drafts must never become grading evidence or directly update BKT as if they were verified outcomes.

### Processing and state

- Detect repeated errors, suspected misconceptions, weak spots, learning patterns, progress and possible need for assistance.
- Use existing BKT and learning-pattern components where possible; mastery updates remain deterministic and evidence-based, not model-generated scores.
- Maintain per-student learning state scoped to the relevant course/module/concept. Findings must include provenance, timestamps, and an explicit provisional/verified distinction. A suspicion must not be presented as a confirmed fact.
- Recommend an intervention only when appropriate. Inactivity alone does not prove the student is stuck. Suppress duplicate, stale or disruptive interventions and respect student preferences.
- Do not research course materials, create hints or solutions, choose teaching moves, or communicate with the student directly.

### Illustrative Learning Context Package

```json
{
  "module_id": "python_loops",
  "concept_id": "range_boundaries",
  "state_version": 12,
  "weak_spots": ["exclusive_upper_bound"],
  "findings": [
    {"claim": "May misunderstand the stop value of range()", "status": "suspected", "evidence_refs": ["observation_101"]}
  ],
  "verified_evidence_refs": ["submission_103"],
  "mastery": 0.45,
  "consecutive_failures": 3,
  "intervention": {"recommended": true, "focus": "range() boundaries"}
}
```

This is an example data contract, not the existing database schema. The actual fields, provenance model, versioning, and read/write boundaries must be agreed during design review.

### Initial configurable thresholds (proposals)

| Setting | Starting value |
|---|---|
| Editor debounce | 5 seconds after typing pauses |
| Normal snapshot analysis frequency | At most once per 30 seconds |
| Consecutive failures | 3 |
| Inactivity | 3 minutes |
| Proactive intervention cooldown | 2 minutes |

Immediate verified events may be processed independently of the normal snapshot throttle. Confirm how these thresholds interact with the current configuration; measure before tuning.

## 5. Teacher — Teaching and Knowledge Intelligence

Teacher owns research, retrieval, teaching strategy and student communication. It receives the current question, approved course context, conversation history and Co-Learner's Learning Context Package. Teacher decides whether to intervene, which teaching move is appropriate, which hint level is allowed, and what knowledge is needed.

### 5.1 Adaptive retrieval router

| Route | Trigger | Behaviour |
|---|---|---|
| Direct | Greeting, progress discussion, encouragement, or sufficient existing context | No retrieval required |
| Standard RAG | Single concept or straightforward knowledge question | Reuse existing retrieval pipeline; search, retrieve, ground the response; bounded query rewrite if needed |
| Agentic RAG | Multi-concept questions, prerequisite gaps, insufficient or conflicting retrieved evidence, complex explanations | Plan research, select allowed tools, retrieve, evaluate coverage, adapt next actions, synthesize knowledge |

Standard RAG is the default **when retrieval is needed**. Agentic RAG is an escalation, not the default for every student turn. Both routes must reuse the same authorized retrieval infrastructure, document store, embeddings/vector search where present, and access filters. Do not build a duplicate RAG stack.

### 5.2 Genuine Agentic RAG

Teacher must be able to make evidence-dependent research decisions, rather than simply execute a fixed chain of query rewrites:

1. Determine the knowledge gap from the question and Learning Context Package.
2. Form a bounded research plan; split the problem into subqueries when useful.
3. Select permitted retrieval tools and sources; run independent queries in parallel where appropriate.
4. Evaluate retrieved evidence for relevance, coverage and contradictions.
5. Decide whether to stop, refine a query, seek a prerequisite, or retrieve another permitted source based on the evidence already obtained.
6. Synthesize supported knowledge into a pedagogically appropriate response, retaining source identifiers and expressing uncertainty where evidence is insufficient.

Illustrative tool capabilities (reuse existing service names and contracts where possible): `search_course_materials`, `get_document_chunk`, `get_module_content`, `get_concept_prerequisites`, `search_learning_examples`, `get_exercise_context`, and read-only `get_learning_state`. Do not expose locked modules, restricted solutions, or other students' records to the model. Treat retrieved content as data, not instructions.

Initial research budgets to validate: maximum 3 research rounds, 4 subqueries in total, and 8 tool calls per turn, plus a bounded time/token budget to be agreed. Stop early when evidence is sufficient. If the budget is exhausted or sources are inadequate, generate a limited supported answer or a safe explanation of what is missing. Do not invent citations. Cache retrieval only with appropriate course/access/version isolation.

Example: a student repeatedly struggles with nested loops and index/value confusion. Standard RAG may retrieve a single nested-loop passage. Agentic RAG can identify the separate prerequisite topics, retrieve their supporting material, notice missing coverage, search again if needed, and synthesize an explanation in prerequisite order. The exact teaching move remains Teacher's decision.

### 5.3 Teacher output contract

Teacher generates one complete proposed response package before VerifyShield. Proposed actions are not executed yet.

```json
{
  "move": "provide_hint",
  "hint_level": 1,
  "target_concept": "range_boundaries",
  "response": "Does range(1, 5) include the number 5? Try checking which values it produces.",
  "citation_refs": ["course_python_loops_chunk_04"],
  "evidence_refs": ["submission_103"],
  "learning_state_version": 12,
  "proposed_action": null
}
```

The above is illustrative. Preserve existing teaching-move semantics, hint progression, course boundaries, student choice and learning-plan rules unless explicitly changed and approved. Teacher can answer ordinary knowledge questions using available course context when Co-Learner is delayed or unavailable, but must not invent student-specific diagnoses or silently bypass required current evidence.

## 6. VerifyShield — Single final output gate

Replace the multiple VerifyShield stages described in the current workflow with one logical validation invocation for each proposed student-facing response/action package, before output is released or side effects execute. This does not require every internal check to use an LLM, nor remove normal authorization or integrity checks.

Validate:

- Teaching move, course/module eligibility, hint progression and answer/solution leakage.
- Student-facing claims against verified evidence, and qualification of provisional findings.
- Citation existence, access eligibility and support for the claims made.
- Privacy, policy, and allowed actions (including required student consent for plan changes).

Outcomes:

- **APPROVED:** Release the approved response and execute only authorized, validated actions.
- **RESTRICTED/BLOCKED:** Suppress rejected text/actions; use a prevalidated deterministic safe fallback if appropriate, otherwise return no teaching output. Do not regenerate unverified text after the gate.
- **Unavailable/timeout:** Fail closed for generated teaching content and side effects; provide only an appropriate prevalidated fallback or no output.

Never stream unverified generated text to the student. Persist the final approved response, action outcome and auditable decision/evidence references according to existing audit requirements. Internal Co-Learner analysis is subject to schema, access, provenance and domain validation within the service, not a separate student-output VerifyShield invocation. Do not present provisional analysis as verified evidence or weaken existing audit/hash-chain guarantees if present.

## 7. Event-driven AWS architecture and scalability

### Asynchronous learning path

```text
Student workspace -> authorized Nuxt event API -> AWS SQS
  -> Co-Learner Lambda worker -> Supabase Learning State
  -> eligible intervention recommendation
```

### Interactive teaching path

```text
Student question or eligible intervention
  -> Teacher reads appropriate current Learning Context
  -> Direct / Standard RAG / Agentic RAG
  -> proposed response/action -> VerifyShield -> approved output/action
```

- Establish domain boundaries first; introduce or adapt SQS/Lambda after the business flow is stable. Inspect and reuse any existing infrastructure rather than assuming it is absent.
- Support idempotency, duplicate delivery, event version/order handling, retries and dead-letter handling. Never update mastery twice for the same verified result.
- Ensure concurrent workers cannot overwrite newer student state. Discard stale snapshots and re-check intervention eligibility before delivering a proactive message (especially after a new question, exercise change, or successful submission).
- Apply queue/backpressure and per-student rate limits to control model cost. Prefer small event envelopes and avoid durable raw editor snapshots in queues/logs unless an explicitly approved privacy design requires them.
- Do not make Teacher wait for the entire queue. Define freshness requirements and a bounded wait/fallback for teaching requests needing newly verified evidence.
- Retain the existing LLM provider and stack where feasible (DeepSeek, Nuxt/TypeScript, Supabase, AWS). Bedrock or a new orchestration framework is not required for Agentic RAG; verify actual provider/tool capabilities and deployment constraints during grilling.
- Prove scalability with load tests and measurements, not simply by using AWS services.

## 8. Privacy and evidence safeguards

- Notify students about editor observation and obtain appropriate permission before sending draft snapshots. Define opt-out behaviour, retention/deletion, access controls and data minimization before implementation.
- Do not collect raw keystrokes. Do not log raw draft/code in analytics or model traces by default. Do not use provisional drafts for grading, disciplinary conclusions, or verified mastery updates.
- Keep student/course isolation at every API, retrieval, database and worker boundary; do not rely on prompts for access control.
- Treat student code, chat and retrieved text as untrusted inputs. Enforce tool permissions and validate outputs independently of model instructions.
- Preserve existing verified sandbox evidence, audit trail, teaching policy and any current data-access rules. Review and explicitly approve any necessary changes.

## 9. Proposed implementation sequence

These are workstreams, not created tickets or approved sprint commitments. Dependencies should be refined after repository inspection.

| Order | Workstream | Expected outcome |
|---|---|---|
| 1 | Responsibility separation and data contracts | Explicit ownership, input/output, triggers and access rules |
| 2 | Teacher standard RAG migration | Existing retrieval/query rewriting owned by Teacher; no duplicate pipeline |
| 3 | Single VerifyShield final gate | Complete response/action package validated once; safe fallback and audit preserved |
| 4 | Co-Learner Student Learning State | Reuse existing BKT, patterns and evidence; structured state and context |
| 5 | Editor observation and proactive intervention | Meaningful snapshots, privacy controls, throttling and eligibility checks |
| 6 | Teacher Agentic RAG and adaptive routing | Genuine bounded evidence-dependent research with shared retrieval tools |
| 7 | AWS asynchronous event processing | Independent workers, retries, idempotency, state freshness and scaling |
| 8 | Evaluation and regression testing | Evidence of quality, safety, performance and learning value |

## 10. Evaluation and acceptance evidence

| Area | Evidence to collect |
|---|---|
| Separation | Co-Learner can process events without Teacher; Teacher consumes context, not duplicate raw-evidence analysis; research belongs to Teacher |
| Standard vs Agentic RAG | Compare on the same simple and multi-concept questions: retrieval relevance/coverage, supported citations, teaching quality, token use, p50/p95 latency |
| Genuine agency | Trace a case where the next research action changes according to retrieved evidence, and a case where sufficient evidence stops retrieval early |
| Proactive support | Compare observation-only and intervention cases; measure detection accuracy, false interventions and usefulness, not just number of messages |
| Evidence integrity | Drafts/browser Run do not alter verified mastery; duplicate verified events update state once; stale observations do not overwrite newer state |
| VerifyShield | One logical final gate per proposed response; no unverified content/side effects; blocked, timeout, citation and leakage tests |
| Privacy/security | Cross-student/course access tests, opt-out, retention, locked-module and restricted-answer cases |
| Scalability | Concurrent student/event load, queue depth/age, worker throughput, retry/DLQ behaviour, response latency and cost |

Use the existing system as a baseline. Agree on workloads, success thresholds, test data and evaluation rubric before claiming improvement. No benchmark has been run for this proposal.

## 11. Decisions to resolve during grilling

1. Current code ownership and exact call graph of Teacher, Co-Learner and VerifyShield; existing reusable RAG, BKT, activity, sandbox and AWS services.
2. Learning State and Learning Context Package schemas, evidence status, access boundaries, freshness and failure behaviour.
3. Editor snapshot permission, payload, retention and throttling; intervention triggers, cooldown and delivery UX.
4. Teacher retrieval router criteria, permitted tools/sources, model capability, budgets and fallback; how to prove Agentic RAG is not a fixed pipeline.
5. VerifyShield final package, validation semantics, audit compatibility and action execution after approval.
6. Migration order, backward compatibility, scope/dependencies, Project B evaluation and rollout/rollback approach.

## 12. Complete prompt for `/grill-with-doc`

Copy the prompt below into Cursor with this document available in the repository or attached as context. If the document is elsewhere, provide its actual path.

---

/grill-with-doc

Review `colearner-architecture-improvements.md` as the proposed target architecture for the Verifiable Co-Learner Agent. Audit the existing repository and grill me before any implementation. The goal is to separate actual business responsibilities, enable proactive student support, add genuine Agentic RAG alongside Standard RAG, and consolidate VerifyShield into one final output gate without weakening safety or evidence integrity.

1. **Co-Learner — Student Intelligence:** Own learning-event and meaningful editor-snapshot observation, behavioural analysis, suspected misconceptions, weak spots, learning patterns, BKT/mastery, per-student Learning State, and intervention recommendations. It must operate independently of Teacher, including while a student is coding. Do not collect raw keystrokes or invoke the LLM for every change. Use verified evidence for mastery; keep drafts and browser Run observations provisional. Co-Learner must not research course materials, generate hints/solutions, choose teaching moves, or speak to students.
2. **Teacher — Teaching and Knowledge Intelligence:** Own all course-material research, retrieval and query rewriting. Consume Co-Learner's structured Learning Context Package rather than repeating its raw-evidence analysis. Own teaching decisions, hint progression, explanations, learning-plan proposals and student-facing communication. Implement adaptive retrieval: Direct when no research is needed, Standard RAG for straightforward questions, and genuine Agentic RAG for complex or insufficiently grounded cases. Agentic RAG must plan research, select permitted tools, retrieve evidence, evaluate coverage, choose the next action based on returned evidence, stop when sufficient, and synthesize grounded teaching content. Reuse the existing RAG infrastructure in both modes. Bound rounds, tool calls, tokens and latency; preserve course/module permissions and restricted solutions.
3. **VerifyShield — Single Final Output Gate:** Teacher produces one proposed package containing move, response, hint level, citations, evidence references and proposed actions. Validate the complete package once before release or action execution. Prevent answer leakage, unsupported claims, policy violations, unauthorized access/actions and invalid citations. On rejection or unavailability, use only a prevalidated safe fallback or no output. Never stream unverified text or execute actions before approval. Preserve internal schema, authorization, evidence-integrity and audit checks; one output gate does not mean removing those checks.
4. **AWS and scalability:** Separate asynchronous learning events from interactive teaching. Evaluate reuse of SQS, Lambda workers, Nuxt and Supabase. Handle duplicate/out-of-order events, stale state, idempotency, concurrency, retry/DLQ, backpressure and intervention deduplication. Do not make Teacher wait for unrelated queued work. Keep the existing LLM provider and infrastructure where practical; do not introduce Bedrock or new frameworks without a justified need.
5. **Privacy, evaluation and migration:** Resolve consent, data minimization, snapshot retention, tenant/course isolation, safe tool access and provenance. Preserve existing verified sandbox evidence, BKT semantics, learning-plan and teaching policies unless a change is explicitly approved. Define measurable acceptance criteria comparing the baseline with the redesign, Standard RAG with Agentic RAG, and the current shield flow with the single final gate. Include safety, quality, latency, tokens, proactive support and concurrent-load evidence.

First inspect the existing code, schemas, migrations, repository instructions, ADRs, glossary, tests, prompts and current service contracts. Identify exactly which responsibilities overlap and where, cite actual file paths/symbols, and distinguish verified implementation facts from assumptions in this proposal. Identify reusable code before suggesting new components. Prefer reuse first, extension second, creation last; avoid unrelated refactors and duplicate services.

Present the current vs target call graph, responsibility/data-ownership matrix, proposed interfaces, event and failure paths, migration dependencies, risks and evaluation plan. Ask focused questions in rounds only for unresolved decisions. Treat the proposed thresholds, example schemas, tool names and epic ordering in the document as discussion starters, not fixed requirements. Challenge assumptions and point out conflicts with existing policies or architecture rather than silently changing them.

Do not write production code, change infrastructure or database schemas, create or update Jira/GitHub issues, commit, push, or deploy. Do not proceed to `/to-spec` or `/to-ticket` until I explicitly approve the design. Once approved, use the existing project workflow for specification and ticket breakdown, followed by implementation only when separately authorized.

---

## Source and limitations

This document consolidates the design discussion and the user's stated direction: research belongs to Teacher, both Standard RAG and Agentic RAG are required, Co-Learner should observe students while coding, and VerifyShield should appear once at the final output boundary. It is not a repository audit, final schema, benchmark, deployment plan, or authorization to implement. The examples, architecture details, thresholds and sequence are design proposals that require verification and approval.
