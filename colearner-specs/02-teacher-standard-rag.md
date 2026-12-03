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

## Grilling decisions (in progress, not yet a spec)

Audited against `main` at `ce9706f` (Spec 01, #420, rolled up by #435). Ownership is ADR 0020; its two temporary exceptions are what this spec removes.

Round 1, agreed:

1. **ADR reference.** The ownership decision is ADR 0020 (`0020-co-learner-student-intelligence-and-teacher-research.md`), landed by #435. Spec 02 cites it and removes the remaining "ADR 0019 exception" wording (for example the rule message in `web/tests/component-imports.test.ts`).
2. **Direct or Standard.** The existing fixed rules decide, unchanged, and are relabelled as the Teacher's research decision: an allowed `explain_concept` or `answer_question` scoped to the current module, then `classifyTurn`. Same timing: after the move check, before render. No new model call; model-chosen research is Spec 07.
3. **Location.** Research stays in the Teacher's `agents` component as one research operation behind `agents/index.ts` (today's `retrieval.ts`, renamed), returning today's `Retrieval`. The turn handler still decides when to call it. No `Teacher.research` method and no new component.
4. **Query rewrite model.** The Teacher's model in both modes; the instruction names the Teacher. Rewrite tokens join the Teacher's `turn` run. In `perAgent` mode the Co-learner's model does Mistake analysis only.
5. **Attribution.** New retrieval decisions are `agent: 'teacher'`, keeping `retrieve_passages`, `reading_suggestion_retrieved`, the reason codes and the `retrieval` record. Historical `co_learner` rows are not rewritten (hash chain). Admin copy says the Teacher retrieved.
6. **Research findings.** Passages leave the Planning brief entirely. Research findings, on the Teacher's side, hold this turn's handed passages or, on a revision, the plan in force's readings, keeping today's finding id and `passage:<id>` record format. A step's reason may name a brief or a research finding (rules 14a/14b check both); a materials step's reading may name only a research finding (rule 14c).
7. **Authorization.** Keep today's guarantees (course-bound search, current-module gate after the redirect, corpus holds no student records or exercise solutions) and pin them with tests. Module tagging of documents is a candidate for Spec 07, not this spec.

Round 2, agreed:

8. **Learning context version 2.** Passages leaving the Planning brief changes the meaning of a Learning context field, so Spec 02 bumps `learningContextVersion` to 2. No adapter: the brief's only reader, the Teacher's prompts, changes in the same PR, and the version is not stored. No other Learning context field changes. Coordinated with Spec 04 through `00-index.md`: whichever spec lands second takes the next number.
9. **Research findings in the audit trail.** The Teacher's `propose_plan` and `revise_plan` decisions gain an optional `research` field: each research finding's id, record and module, plus the passage's document, section and page. New nullable `jsonb` column with a shape check, following `brief` (`20261202120000`) and `retrieval` (`20261203090000`).
10. **VerifyShield input.** `TurnSnapshot` gains `researchFindings` beside `briefFindings`. `decide.ts` reads readable passage ids from their `passage:` records itself, so its runtime import of `briefPassageIds` from `co-learner` goes, and the boundary test forbids the VerifyShield importing the Co-learner at runtime.
11. **Rule ids and codes unchanged.** `plan_reading_in_brief`, `PASSAGE_IN_BRIEF`, `PASSAGE_NOT_IN_BRIEF`, `plan_reason_grounded`, `PLAN_REASONS_GROUNDED`, `plan_finding_record` and `reading_suggestion_retrieved` keep their bytes. Only the admin explanations in `app/admin/decisions.ts` change to "the Planning brief or the research findings".
12. **Prompt changes.** In `plan.txt`, `propose.txt` and `render-explain-mistake.txt`, the passage lines move out of `Planning brief` into a new `Research findings` section right after it, each line unchanged. The plan instructions name the Research findings for readings and either list for reasons. `reading.txt` and `render-hint-1.txt` stay byte-identical. A new snapshot pins the Teacher-voiced query-rewrite prompt.
13. **Failed research.** A search that throws writes a Teacher `retrieve_passages` decision that is not a ruling, so it can never be read as a successful retrieval:
    - outcome `search_failed`, a third outcome beside `ruled` and `step_cap`;
    - verdict, rule id, rule checks, ruled move and ruled scope all null;
    - reason code `SEARCH_FAILED`;
    - a `retrieval` record of the rounds completed before the failure, `handed: []` and `suggestion: null`.

    The Teacher answers directly. No reading suggestion is asked for, and the failure is not a first sign for a plan, because nothing was handed on. `decisions_outcome` gains this third branch, and `DecisionOutcome` and the admin readers learn it. Today they treat any row without a verdict as "step cap"; they must show "search failed — nothing handed to the Teacher" instead. A turn routed to direct still writes nothing.
14. **Spec 07 seam.** One research operation in `agents` (server-bound scope, question, conversation, search, config, the Teacher's rewriter, returning today's `Retrieval`) and one research-decision function returning `'direct' | 'standard'`. The stored `classification` values (`needs_reading`, `no_retrieval`) stay. Spec 07 adds `'agentic'` and any record field it needs.
15. **Tickets, in order.**
    1. *Teacher research:* rename `retrieval.ts` to `research.ts`, add the research-decision function, move the rewrite to the Teacher's model with its snapshot, write `agent: 'teacher'`, add the `search_failed` outcome, update the admin copy, turn the boundary-test exception into a permission for `agents/research.ts` only, rename the `co-learner-retrieval-*` tests, and add the authorization pins.
    2. *Research findings:* take passages out of the brief, add research findings with their prompt section, snapshot field and decision column, apply rules 14a–c against them, bump the Learning context to version 2, and update the three snapshots.

    Each ticket updates its C4 pages (`06-agents`, `21-co-learner`, `03-verify-shield`, `02-turn`, `08-storage`) and the glossary sentences that say "until the Standard RAG migration". Ticket 2 adds a one-line note to ADR 0020 that both exceptions are removed. No new ADR. Each PR reverts on its own; the migrations only add a nullable column and widen a check constraint.

Hash-chain compatibility:
- `private.decision_content_hash` is not changed. The new `research` column, like `brief` and `retrieval`, is not named by it.
- Rows from before Spec 02 keep their `agent: 'co_learner'` retrieval decisions, their briefs holding passages, and their hashes, and still read through `briefFrom` and show in the admin drawer as stored.
- New rows are hashed by the unchanged function. The `search_failed` outcome is new rows only.
- Whether VerifyShield checks pass or fail stays tamper-evident through the hashed `rule_checks`. The `brief`, `retrieval` and `research` payloads are not hash-covered; that was already true of `brief` and `retrieval`. It is recorded as an open item for Spec 03, falling back to Spec 09 (`00-index.md`, "Unhashed decision payloads").

Acceptance evidence to add:
- The benchmark gives the same verdicts before and after.
- Capture the Spec 09 baseline before ticket 1.

Grilling concluded (rounds 1 and 2). Spec published as #436 (`ready-for-agent`). Tickets not yet created.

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
