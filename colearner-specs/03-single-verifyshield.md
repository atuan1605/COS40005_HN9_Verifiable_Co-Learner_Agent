# Single VerifyShield Final Output Gate

**Status:** Proposed design brief | **Dependencies:** 01, 02

## Objective

Validate complete teaching output and proposed actions at one logical final gate.

## Scope and requirements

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

**Carried in from Spec 02:** the decision hash chain does not cover the `brief`, `retrieval` and `research` payload columns (see "Unhashed decision payloads" in `00-index.md`). Decide here whether the final gate's audit guarantee extends to them, without breaking verification of historical rows.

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

## Out of scope

Do not remove database authorization, internal schema validation, evidence checks or audit/hash-chain protections. No Agentic RAG or editor tracking implementation in this spec.

## Acceptance evidence and decisions

One logical gate per proposed response/action; no unchecked text or side effects; verify hint progression, answer leakage, citations, evidence, module boundaries, privacy, actions, timeout and deterministic fallback. Persist audit decisions and approved output; test regression against current policy.

## Design and implementation rules

- This is a proposed design brief for `/grill-with-doc`, not an approved specification. Inspect actual code, tests, ADRs, glossary, schemas, migrations and repository instructions; cite paths and symbols. Distinguish verified current behaviour from proposals.
- Reuse first, extend second, create last. Preserve existing student/course isolation, verified sandbox evidence, audit integrity, teaching rules and required documentation unless a change is explicitly approved. No unrelated refactoring.
- Confirm dependencies, test seams, acceptance criteria, rollout and rollback. Ask focused questions only for unresolved decisions. Treat examples, thresholds and names as proposals.
- Do not write production code, change databases/infrastructure, modify Jira/GitHub issues, commit, push or deploy. Wait for explicit approval before `/to-spec`, then `/to-ticket`, and separate implementation authorization.

## Copyable Cursor prompt

```text
/grill-with-doc

Read `colearner-specs/03-single-verifyshield.md` and `colearner-specs/00-index.md`. Audit the existing implementation and grill me only on **Single VerifyShield Final Output Gate**. Confirm dependencies and existing reusable components, identify conflicts with approved specs and repo rules, and resolve the open decisions needed to produce a focused spec. Use the scope, exclusions and acceptance evidence in this brief as the discussion basis. Do not expand into other specs. Do not implement, modify issues, commit, push or deploy. Wait for my approval before `/to-spec`.
```
