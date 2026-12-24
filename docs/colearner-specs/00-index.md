# Co-Learner Architecture — Spec Roadmap

**Status:** Proposed decomposition of `colearner-architecture-improvements.md`. These are design briefs, not approved implementation specs or created tickets.

## Approved direction from discussion

Co-Learner owns student intelligence and observes meaningful editor changes; Teacher owns research (both Standard RAG and genuine Agentic RAG), pedagogy and communication; VerifyShield is one logical final output gate. Preserve verified evidence, privacy and internal authorization. AWS asynchronous processing is a proposed workstream, not a reason to rewrite the stack.

## Spec order and dependencies

| ID | Design brief | Depends on |
|---|---|---|
| 01 | [Agent Responsibility Separation](01-agent-responsibility-separation.md) | None — foundation |
| 02 | [Teacher Standard RAG Migration](02-teacher-standard-rag.md) | 01 |
| 03 | [Single VerifyShield Final Output Gate](03-single-verifyshield.md) | 01, 02 |
| 04 | [Co-Learner Student Learning State](04-student-learning-state.md) | 01; coordinate with 03 |
| 05 | [Privacy-Preserving Editor Observation](05-editor-observation.md) | 04 |
| 06 | [Proactive Learning Intervention](06-proactive-intervention.md) | 03, 04, 05 |
| 07 | [Teacher Agentic RAG & Adaptive Retrieval](07-teacher-agentic-rag.md) | 02, 03; consume 04 context when available |
| 08 | [AWS Asynchronous Co-Learner & Scalability](08-aws-event-processing.md) | 04, 05, 06; stable contracts from 01/03 |
| 09 | [Evaluation, Regression & Project B Evidence](09-evaluation-regression.md) | All applicable preceding specs; define baseline before changes |

Spec 01 establishes shared contracts; Spec 03 should be stable before proactive responses or Agentic RAG output are released. Specs 04 and 07 can proceed in parallel after their respective dependencies, if interfaces are agreed. Capture the baseline for Spec 09 before implementation, then measure at each milestone. Revalidate the ordering during grilling; no sprint commitment is implied.

## Workflow

Run `/grill-with-doc` using one brief and this index; after approval use `/to-spec` for that brief only, then `/to-ticket`. Implement approved tickets separately with `/implement` or `/implement-with-superpower`. Do not reopen decisions from prior approved specs unless a real conflict appears; record cross-spec dependencies and changes explicitly.

## Cross-spec coordination

- **Learning context contract version.** `learningContextVersion` is 1 on `main` (Spec 01, #420). Spec 02 bumps it to **2**, because the Planning brief inside it stops carrying passages, which move to the Teacher's research findings. No other Learning context field changes. A spec that also changes the Learning context (Spec 04 in particular) takes the next free number when it lands. If it lands before Spec 02, Spec 02 takes the number after it. Neither spec changes the other's fields.
- **Unhashed decision payloads (open; Spec 03 first, else Spec 09).** `private.decision_content_hash` covers a fixed set of decision columns, including `rule_checks`, so each VerifyShield check's pass or fail is tamper-evident. The optional payload columns are not covered: `brief` (Planning brief), `retrieval` (rounds, handed passages, suggestion verdict) and, from Spec 02, `research` (research findings on plan decisions). They were left out on purpose, so historical hashes still verify. As a result, an edit to what a plan or reading rested on cannot be detected. Spec 02 keeps this as it is. Spec 03, which consolidates the gate's audit guarantees, should decide whether to cover these payloads, for example with a second, versioned hash that leaves the existing chain verifiable. If it doesn't, Spec 09 records it as a known limitation in its evidence-integrity results.

## Common boundaries

- Keep provisional drafts/browser Run separate from verified evidence and mastery; no raw keystrokes; privacy controls before collection.
- Keep one final output gate without removing internal validation, access control, evidence integrity or audit guarantees.
- Standard RAG and Agentic RAG share authorized retrieval infrastructure. Default to Standard when retrieval is needed; Agentic for justified complexity.
- Reuse the existing stack and services; no unnecessary model calls or frameworks.
- All sample schemas, settings, thresholds and tool names are proposals. Inspect actual repository before approving design.

## Source

Derived from `colearner-architecture-improvements.md` supplied in this conversation. The original is included for reference, not as an instruction to implement the whole redesign at once.
