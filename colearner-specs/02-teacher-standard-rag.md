# Teacher Standard RAG Migration

**Status:** Proposed design brief | **Dependencies:** 01

## Objective

Transfer current research ownership to Teacher without rebuilding retrieval.

## Scope and requirements

Move existing course-material retrieval, query rewriting and document selection from Co-Learner to Teacher. Reuse existing retrieval service, document store, embeddings/vector search if present, access filters and citation references. Teacher receives student question, module context and learning context; choose Direct when retrieval is unnecessary, Standard RAG otherwise. Keep bounded existing query rewrite/fallback behaviour. Ensure locked modules, restricted solutions and other students' records are inaccessible. Treat documents as untrusted data. Preserve current output verification until Spec 03 is ready.

Inspect how research is currently triggered relative to Teacher moves and citation checks. Agree on the new call site, ownership, authorization, failure handling and citation provenance.

## Out of scope

Agentic RAG research loop belongs to Spec 07; no new vector database or separate research agent.

## Acceptance evidence and decisions

Existing retrieval tests pass after relocation; direct turns do not retrieve; relevant course sources remain accessible only to authorized students; Co-Learner makes no retrieval calls; citation IDs and fallback behavior are preserved.

## Design and implementation rules

- This is a proposed design brief for `/grill-with-doc`, not an approved specification. Inspect actual code, tests, ADRs, glossary, schemas, migrations and repository instructions; cite paths and symbols. Distinguish verified current behaviour from proposals.
- Reuse first, extend second, create last. Preserve existing student/course isolation, verified sandbox evidence, audit integrity, teaching rules and required documentation unless a change is explicitly approved. No unrelated refactoring.
- Confirm dependencies, test seams, acceptance criteria, rollout and rollback. Ask focused questions only for unresolved decisions. Treat examples, thresholds and names as proposals.
- Do not write production code, change databases/infrastructure, modify Jira/GitHub issues, commit, push or deploy. Wait for explicit approval before `/to-spec`, then `/to-ticket`, and separate implementation authorization.

## Copyable Cursor prompt

```text
/grill-with-doc

Read `colearner-specs/02-teacher-standard-rag.md` and `colearner-specs/00-index.md`. Audit the existing implementation and grill me only on **Teacher Standard RAG Migration**. Confirm dependencies and existing reusable components, identify conflicts with approved specs and repo rules, and resolve the open decisions needed to produce a focused spec. Use the scope, exclusions and acceptance evidence in this brief as the discussion basis. Do not expand into other specs. Do not implement, modify issues, commit, push or deploy. Wait for my approval before `/to-spec`.
```
