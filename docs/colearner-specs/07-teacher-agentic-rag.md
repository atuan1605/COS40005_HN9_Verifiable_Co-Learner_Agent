# Teacher Agentic RAG & Adaptive Retrieval

**Status:** Proposed design brief | **Dependencies:** 02, 03; consume 04 context when available

## Objective

Add genuine evidence-dependent research to Teacher alongside existing Standard RAG.

## Scope and requirements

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

## Out of scope

No separate research agent, duplicate retrieval stack, default Bedrock migration or new framework without justification. Do not redo Spec 02.

## Acceptance evidence and decisions

Trace cases proving next research action changes based on retrieved evidence and early termination when sufficient. Test authorized tools, budgets, citation grounding, insufficient evidence and fallback. Compare Standard vs Agentic RAG on identical simple and complex questions for relevance, coverage, teaching quality, latency and tokens.

## Design and implementation rules

- This is a proposed design brief for `/grill-with-doc`, not an approved specification. Inspect actual code, tests, ADRs, glossary, schemas, migrations and repository instructions; cite paths and symbols. Distinguish verified current behaviour from proposals.
- Reuse first, extend second, create last. Preserve existing student/course isolation, verified sandbox evidence, audit integrity, teaching rules and required documentation unless a change is explicitly approved. No unrelated refactoring.
- Confirm dependencies, test seams, acceptance criteria, rollout and rollback. Ask focused questions only for unresolved decisions. Treat examples, thresholds and names as proposals.
- Do not write production code, change databases/infrastructure, modify Jira/GitHub issues, commit, push or deploy. Wait for explicit approval before `/to-spec`, then `/to-ticket`, and separate implementation authorization.

## Copyable Cursor prompt

```text
/grill-with-doc

Read `colearner-specs/07-teacher-agentic-rag.md` and `colearner-specs/00-index.md`. Audit the existing implementation and grill me only on **Teacher Agentic RAG & Adaptive Retrieval**. Confirm dependencies and existing reusable components, identify conflicts with approved specs and repo rules, and resolve the open decisions needed to produce a focused spec. Use the scope, exclusions and acceptance evidence in this brief as the discussion basis. Do not expand into other specs. Do not implement, modify issues, commit, push or deploy. Wait for my approval before `/to-spec`.
```
