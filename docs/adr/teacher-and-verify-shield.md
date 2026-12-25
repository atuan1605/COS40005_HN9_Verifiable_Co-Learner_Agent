# Teacher and VerifyShield

## 0001. Scope is labelled by the teacher agent and ruled on by the VerifyShield

The VerifyShield must block the teacher agent from answering questions about closed modules or anything out of course, but it may not call a language model, or a ruling could not be replayed from the decision log. So the teacher agent's proposed move carries a scope label (a module, or "out of course") chosen by the language model with the student's course roadmap and mastery in its prompt, and the VerifyShield rules on that label deterministically against the student's unlocked modules, downgrading to a Redirect. A fixed keyword list, built from the course's Out of Scope list and the names of closed modules, is checked as a backstop against a mislabelled move.

### Considered Options

- **The VerifyShield classifies the question itself with a language model**: rejected, because it ends determinism and with it replay.
- **Tell the teacher agent the rule in its prompt and trust it**: rejected, because nothing would be ruled on, logged, or testable by OffEval.

### Consequences

The rule is only as good as the label: a student who talks the language model into mislabelling a question can still get an answer the keyword backstop does not catch. We accept this for sprint 1; OffEval's adversarial set should measure how often it happens.

## 0003. Role is ruled on by the VerifyShield, not by the proposal schema

The Deskmate this record argues from has since been removed, and the Teacher is the only agent that proposes. The reasoning still holds for any move outside the Teacher's list.

Both agents' proposals are parsed against one schema that holds every move an agent may propose (every move except the VerifyShield's own Redirect). Which moves each agent may make is stated in its prompt and ruled on only by the VerifyShield against the role table. If the schema itself refused a Deskmate hint, the role rule could never fire: an overstep would become a parse failure that is never logged, the decision log could not show it, and switching the VerifyShield off could not show the behaviour without it.

### Considered Options

- **A proposal schema per agent, derived from the role table**: rejected. It is tighter, but it moves the role check out of the VerifyShield into a parse error that is neither ruled on, logged, nor replayable.

### Consequences

A model can still propose a move outside its role, and that costs a block and a silent agent for the turn. We accept this, because every such block is a logged, countable ruling.

## 0023. The Teacher's reply is checked whole before release

*status: accepted; amends: [0014, 0020]*

Until now the VerifyShield ruled the Teacher's proposed move before the Teacher wrote, and the reply's words
streamed to the student as the model produced them. Nothing checked the words themselves, and a reading
suggestion was checked only after the reply had been shown and stored. Spec 03 asks for one final gate and
that no unverified generated text ever reaches the student.

Every generated Teacher text is now buffered on the server. The Teacher's **Response package**, its move,
its reply and any reading suggestion, goes to one VerifyShield entry point, which runs the move check, the
reading-suggestion check and one new deterministic rule, `solution_disclosure`. That rule reuses the
line and fragment screen the Mistake analysis check already applies, against the exercise's reference
solution and the correct option of the current Quiz question. Only an approved package is released and
stored; the student sees a "checking" stage, then the whole reply. A blocked package, or an exception in
the gate, is replaced by the existing fixed "could not answer" message, never regenerated, and the
blocked text is not kept. Fixed texts, such as the daily-limit notice, skip the gate.

The gate's checks join the Teacher decision's existing hashed `rule_checks`; no column and no hash changes.
The administrator's switch that turns the move check off leaves the disclosure rule and the fallback on.
The VerifyShield page can also switch off single teaching rules of the move check, and never one of the reply rules;
a rule that is off is recorded in the decision's rule checks as `RULE_OFF`.
A plan proposal stays a separate, later Teacher decision with its own ruling. The Co-learner's analysis check
is unchanged and is the Co-learner's internal validation, not the final gate.

### Considered Options

- **Keep streaming and flag a failed reply afterwards**: rejected. The student would already have read
  the text the gate refused.
- **Check sentence by sentence while streaming**: rejected. A solution can be split across sentences, and
  a per-sentence verdict cannot rule the reading suggestion with the reply.
- **A model-based claims check in the gate**: deferred. It adds a model call, a timeout and a failure mode to
  every turn; provisional wording stays a prompt rule (ADR 0021).
- **Hash the `brief`, `retrieval` and `research` payloads with a second versioned hash**: deferred; Spec 09
  records the gap as a known limitation.

### Consequences

Students wait for the whole reply instead of watching it stream; OffEval records the time to the first
visible reply text. The Teacher's output contract becomes version 2, the Response package; the Learning
context does not change.

### Amendments

- **One migration after all.** The decision log needs no migration, but the Teacher run of a blocked
  package records its own outcome, `blocked`, so `20261203235000_teacher_run_blocked.sql` widens the
  `teacher_runs.outcome` check constraint. It is additive: rollback is a revert plus restoring the old
  constraint once no `blocked` row remains.
- **Redirects are fixed text.** A redirect's words come from the deterministic `redirectText` (or the fixed
  plan-request redirect), not from the model, so they are released without the gate like the other fixed texts.
- **A gate that throws is recorded.** If the gate raises while ruling the move or the package, the turn fails
  closed with the could-not-answer message, and the Teacher decision records verdict `block` with the rule
  check `{ ruleId: 'response_package', passed: false, reasonCode: 'GATE_FAILED' }`.
- **A hint that could not be worded is given in the course's words** (added December 2026). When the approved
  move is a hint of the current module and the Teacher's words are blocked, or the model writes none, the
  student gets that rung of the Hint ladder as the course wrote it, instead of the could-not-answer message.
  The rung is not generated, but it goes through the gate all the same, so one that holds part of the current
  exercise's solution is withheld and the fixed message stands. It counts as the rung given. A blocked
  wording is then recorded as `downgrade` to that hint with the failing rule, and the Teacher run stays
  `blocked` or `failed`. So a lecturer's hints may be read by students word for word, and the lecturer's
  pages say so.
- **The current Quiz question is the open one.** It is the question answered on this turn, otherwise the
  module's first question the student has not yet solved. Its correct option is screened on every gated
  path, the module introduction and plain messages included, not only on a Quiz answer turn.
- **The exercise's own text is no disclosure** (added December 2026). The screen also matched the solution's
  `def` line, so a reply that only named the function the exercise asks for, such as `total(ds)`, was blocked
  on every exercise of the Python course. The gate now also carries the current exercise's statement and
  starter code, and code found there does not count. The Teacher does not get the Interviewer's allowance for
  simple calls (ADR 0027), because a call such as `int(text)` can be a whole solution.
- **Internal move names never reach a student** (added December 2026). Teacher replies were showing move
  names such as `[hint_level_1]` or `Approved move: ...`, copied from the render prompt. A prompt that asks
  for words (rendering, Find, reading suggestion, query rewrite) now shows no move name: the approved move is
  asked for in plain words, and only the propose prompt shows the move that approved each earlier line. A
  label heading the Teacher's words is cut before they are ruled, stored or shown, so a harmless label does
  not cost the student the answer. A second deterministic rule, `internal_move_identifier`, blocks a reply
  (`MOVE_IDENTIFIER_LEAKED`, else `NO_MOVE_IDENTIFIER`) that still names a move anywhere. It is built from the
  move list, matches whole identifiers only, runs with the move check switched off, and its block follows the
  same path as a disclosure: the course's hint or the fixed message, never a new generation.
- **Work is not called correct before the server has found it so** (added December 2026). A third
  deterministic rule, `correctness_claim`, blocks a reply (`CLAIM_NOT_VERIFIED`, else `NO_UNVERIFIED_CLAIM`)
  that says the student's whole code, solution or exercise is right, works, is solved or passes the tests,
  unless the latest checked submission of the current exercise passed. On a turn that carries a failed test
  or a wrong Quiz answer it also blocks praise for the answer itself. Praise for a part of the work,
  conditions, questions and denials pass. It is an English phrase list, so an unusual wording can still get
  by. The render prompt states what the server found, so that a block is rare, and a draft edited after a
  passed submission is not noticed.

## 0024. Agentic research is bounded and hands on only assessed evidence

*status: accepted; amends: [0020]*

Spec 07 lets the Teacher research until its evidence is good enough, instead of one search and at
most two rewrites. A free loop would let a model pick its own tools, course scope and duration, and
would hand unassessed text to the Teacher. The approved behavior keeps the server in charge of
scope and permission and makes the model's only freedom an assessment of evidence already read.

### Decision

- After the first authorized search, an assessor decides from the evidence whether coverage is
  sufficient, conflicting, partial or insufficient, and whether to finish, search again with
  evidence-dependent queries, or read the public materials of an allowed module. A sufficient
  result stops as standard research; the route becomes agentic only when the loop continues.
- Only passages actually shown and module contents actually read may support the answer. Invented
  ids, unauthorized module reads and non-assessment actions are refused as `invalid`, and the run
  hands nothing on.
- Conflicting passages are removed from support. An `insufficient`, `partial`, `conflicting` or
  `budget` stop builds no passage-grounded plan finding. A Find still answers from the supported
  passages, or else the best that reached the threshold, with a reading card, and the Teacher is
  told to state that the coverage is incomplete (Spec 10, #560). Only no passage at all reads as
  "nothing found".
- The hard ceilings are three evidence rounds, four queries, eight tool calls, three assessments
  and a ten-second phase deadline. A server override can reduce these values but never raise them.
  Each assessment may request at most 512 output tokens, with the research abort signal and no
  provider retries.
- The trace is the contract: `ResearchTrace` in `web/shared/research.ts` and the assessment schema
  in `web/server/agents/adaptive-research.ts` carry route, stop reason, coverage, failure stage,
  counters and action steps, never private reasoning or source text. Pinned tests and the
  comparison baseline fail if their shape or behavior changes. This trace rides on Teacher output
  contract version 2
  ([ADR 0023](#0023-the-teachers-reply-is-checked-whole-before-release)) and leaves the Learning
  context v2 shape unchanged; the assessment schema, not the prompt, is the pinned contract.
- The capability is off by default. The turn enables it only when server configuration
  `agenticResearch` is `on`, `true` or `1`; browser input cannot enable it. Rollback is setting the
  flag off, which restores standard research on the next server start.

### Evidence for the defaults

`web/off-eval/research/compare.ts` runs five scripted question classes through standard and
agentic research and retains `baseline.json`. Its reduced-limit sweep shows that simple and
conflicting questions settle in one assessment, while multi-part, prerequisite-gap and
insufficient-evidence questions need more than one round, query or tool: with one of each, all
three stop on `budget` instead of reaching their expected outcome. The defaults therefore cover
every class with headroom, and no relaxation is proposed.

### Considered Options

- **A fixed rewrite chain**: rejected. It is not evidence-dependent and cannot stop early when the
  first search is already sufficient.
- **An open research loop with model-chosen tools**: rejected. It would move course scope,
  authorization and duration out of the server's hands.
- **Handing on partial evidence with a warning**: rejected. The Teacher cannot ground a reading
  card or a plan finding on unassessed or contradictory support.
- **Raising the ceilings for slower providers**: rejected without evidence. The deadline is a
  phase budget, not a model-speed target, and a timeout already stops cleanly.

### Consequences

The scripted comparison proves the workflow, its guards and its budgets. It calls no model, so
real-model relevance judgment, teaching quality and token cost remain unmeasured; that limitation
is stated in the report and must be reported at roll-up. A real-model comparison can reuse the
same fixtures and report shape without changing the contract.
