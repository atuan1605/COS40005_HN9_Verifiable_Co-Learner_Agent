// How the administrator's pages word a decision and its hash chain, and how the verdict drawer
// turns a decision's rule checks into plain English.

import type { AdminChainBreak, AdminDecision } from '#shared/admin'
import { maxToolSteps, type DecisionAgent } from '#shared/turn'

// The reason code stays the stored value; this is the only place it is worded.
const reasons: Record<string, string> = {
  VERIFYSHIELD_OFF: 'VerifyShield was off, so the move was allowed unchecked.',
  NO_PLACEMENT: 'The turn had no module or exercise to rule against.',
  ALL_RULES_PASSED: 'Every rule passed, so the move was allowed.',
  ROLE_PERMITTED: 'The role table lets this agent make this move.',
  ROLE_FORBIDDEN: 'The role table does not let this agent make this move.',
  NO_CLOSED_KEYWORD: 'The student\'s message names no closed module and nothing out of course.',
  OUT_OF_COURSE_KEYWORD: 'The student\'s message names something outside the course.',
  MODULE_CLOSED_KEYWORD: 'The student\'s message names a module that is still closed.',
  IN_COURSE: 'The move is about a module of this course.',
  OUT_OF_COURSE: 'The move is about something outside the course.',
  SCOPE_UNKNOWN: 'The move names a module the course does not have.',
  MODULE_UNLOCKED: 'The move is about a module the student has unlocked.',
  MODULE_CLOSED: 'The move is about a module the student has not unlocked yet.',
  MODULE_KNOWN: 'The suggested module is part of the course.',
  ADVANCE_UNKNOWN_MODULE: 'The suggested module is not part of the course.',
  NOT_CURRENT_MODULE: 'The suggested module is not the one the student is already in.',
  ADVANCE_TO_CURRENT: 'The suggested module is the one the student is already in.',
  MISTAKE_SHOWN: 'The student made a mistake this turn: a failed test or a wrong quiz answer.',
  MISTAKE_NOT_SHOWN: 'The turn shows no mistake: no failed test and no wrong quiz answer.',
  HINT_IN_ORDER: 'The hint is at most one rung above the last one given.',
  HINT_STEP_ALLOWED: 'The hint is two rungs above the last one given, which the administrator allows.',
  RULE_OFF: 'An administrator switched this rule off, so it was not checked.',
  HINT_SKIPPED: 'The hint skipped a rung of the hint ladder.',
  evidence_matches: "The analysis is about this student's own verified failure in this module.",
  evidence_mismatch: 'The analysis does not match the student, module or failure it was asked about.',
  schema_valid: "The Co-learner agent's output has the shape of a Mistake analysis.",
  schema_invalid: "The Co-learner agent's output is not a valid Mistake analysis.",
  all_observations_passed: 'Every observation is plain prose about the evidence and reveals no answer.',
  observations_trimmed: 'Some observations quoted code, the reference solution or the answer, and were removed.',
  no_observation_passed: 'No observation passed: each quoted code, the reference solution or the answer.',
  one_question: 'The message asks one question.',
  not_one_question: 'The message does not ask exactly one question.',
  no_judgement: 'The question does not judge the last answer.',
  judges_answer: 'The question judged the last answer.',
  NO_DISCLOSURE: 'The text reveals no reference solution.',
  SOLUTION_DISCLOSED: 'The text reveals part of a reference solution.',
  NO_UNVERIFIED_CLAIM: 'The text does not call unchecked work correct.',
  CLAIM_NOT_VERIFIED: 'The text says the work is correct, but the server has not found it so.',
  NO_MOVE_IDENTIFIER: 'The text names no internal Teacher agent move.',
  MOVE_IDENTIFIER_LEAKED: 'The text names an internal Teacher agent move, which a student must not see.',
  module_in_course: 'The question is about a module of the course.',
  module_not_in_course: 'The question names a module the course does not have.',
  out_of_course_topic: 'The question names something outside the course.',
  quotes_found: 'Every statement quotes an answer word for word.',
  no_grade: 'No statement gives a score, level, pass or recommendation.',
  grade_trimmed: 'Statements giving a score, level, pass or recommendation were removed.',
  all_statements_passed: 'Every statement of the analysis passed.',
  statements_trimmed: 'Some statements failed a check and were removed.',
  no_statement_passed: 'No statement of the analysis passed.',
  PASSAGE_RETRIEVED: 'The Teacher agent\'s reading suggestion names a passage the Teacher agent retrieved this turn.',
  PASSAGE_NOT_RETRIEVED: 'The Teacher agent\'s reading suggestion named a passage not retrieved this turn, so it was refused and the reply went out without it.',
  NO_SUGGESTION: 'The Teacher agent retrieved passages and suggested no reading.',
  NO_PASSAGE_ABOVE_THRESHOLD: 'No passage passed the threshold, so the Teacher agent answered without passages or a suggestion.',
  PASSAGE_IN_BRIEF: 'Every reading on a plan step is on a materials step and names a passage of the Planning brief or the research findings.',
  PASSAGE_NOT_IN_BRIEF: 'A plan step\'s reading was not on a materials step or named a passage outside the Planning brief or the research findings, so the reading was dropped and the step stayed.',
  BRIEF_FROM_RECORDS: 'The Co-learner agent wrote the brief from the student\'s verified records across the unlocked modules.',
  PLAN_REASONS_GROUNDED: 'Every plan step reason names a finding of the Planning brief or a fact the server wrote about the item.',
  PLAN_FINDINGS_EXIST: 'Every finding a reason names is on the records it was read from.',
  PLAN_REASON_UNGROUNDED: 'A plan step named a reason that is not a finding this plan was given, so the reason was dropped and the step stayed.',
  PLAN_FINDING_RECORD_MISSING: 'A finding a reason named is not on the records it was read from, so the reason was dropped and the step stayed.',
  PLAN_STEP_COUNT_OK: 'The plan has an allowed number of steps.',
  PLAN_WITHOUT_STEPS: 'The plan had no steps, so it was blocked.',
  PLAN_TOO_LONG: 'The plan had too many steps, so it was blocked.',
  PLAN_STEPS_IN_MODULE: 'Every plan step is one of the items that could be picked, each once.',
  PLAN_STEPS_DROPPED: 'A plan step was not one of the items that could be picked, or repeated one, so it was dropped.',
  PLAN_NO_STEPS_IN_MODULE: 'No plan step was one of the items that could be picked, so the plan was blocked.',
  SUPPORT_SIGN: 'The student\'s records showed a support sign, so a check-in was allowed.',
  NO_SUPPORT_SIGN: 'There was no support sign, so the check-in was blocked.',
  PLAN_IN_FORCE: 'A module plan was in force, so a check-in was allowed.',
  NO_PLAN_IN_FORCE: 'There was no module plan to check in on or revise.',
  PLAN_REQUEST_OTHER_MODULE: 'A module plan was asked for another module than the current one.',
  PLAN_TRIGGER_SEEN: 'Something had happened since the module plan was last revised.',
  PLAN_NO_TRIGGER: 'Nothing had happened since the module plan was last revised, so it became a check-in.',
  APPROACH_NOT_TRIED: 'The student had not yet tried their approach, so the hint became a check-in.',
}

export function reasonText(reasonCode: string): string {
  return reasons[reasonCode] ?? reasonCode
}

// What the decision table shows in the verdict column: the verdict (with a downgrade's move), or
// the step cap or the failed search, neither of which is a verdict.
export function outcomeText(decision: Pick<AdminDecision, 'outcome' | 'verdict' | 'ruledMove' | 'ruledScope'>): string {
  if (decision.outcome === 'search_failed') return searchFailedText
  if (decision.outcome === 'step_cap' || !decision.verdict) return 'step cap'
  if (decision.verdict !== 'downgrade' || !decision.ruledMove) return decision.verdict
  const scope = decision.ruledScope ? ` · ${decision.ruledScope}` : ''
  return `downgrade → ${decision.ruledMove}${scope}`
}

export const searchFailedText = 'search failed — nothing handed to the Teacher agent'

const searchFailedNote = 'The passage search failed, so nothing was handed to the Teacher agent and the VerifyShield had nothing to rule on. The Teacher agent replied from no passages.'

const stepCapNote = `The Teacher agent reached its ${maxToolSteps}-step limit before proposing a move, so it said nothing and the VerifyShield had nothing to rule on.`

export interface DrawerCheck {
  ruleId: string
  passed: boolean
  // An administrator had switched the rule off, so it neither passed nor failed.
  skipped?: boolean
  reason: string
  deciding: boolean
}

export function drawerChecks(decision: Pick<AdminDecision, 'outcome' | 'ruleId' | 'reasonCode' | 'verdict' | 'verifyShieldOn' | 'ruleChecks'>): {
  note: string | null
  checks: DrawerCheck[]
} {
  if (decision.outcome === 'search_failed') return { note: searchFailedNote, checks: [] }
  if (decision.outcome === 'step_cap' || decision.ruleId === null || decision.reasonCode === null) {
    return { note: stepCapNote, checks: [] }
  }
  if (!decision.verifyShieldOn) {
    return { note: 'VerifyShield was off, no rules were checked.', checks: [] }
  }
  if (decision.ruleChecks === undefined) {
    return {
      note: 'Earlier rule checks were not recorded for this decision.',
      checks: [{
        ruleId: decision.ruleId,
        passed: decision.verdict === 'allow',
        reason: reasonText(decision.reasonCode),
        deciding: true,
      }],
    }
  }
  const last = decision.ruleChecks.length - 1
  return {
    note: null,
    checks: decision.ruleChecks.map((check, index) => ({
      ruleId: check.ruleId,
      passed: check.passed,
      ...(check.reasonCode === 'RULE_OFF' ? { skipped: true } : {}),
      reason: reasonText(check.reasonCode),
      deciding: index === last,
    })),
  }
}

export interface ToolCallView {
  name: string
  // The input the model gave, as JSON.
  input: string
  summary: string
}

// The tools an agent called before its move, in order, as the decision review shows them.
export function toolCallsView(decision: Pick<AdminDecision, 'toolTrace'>): { note: string | null, calls: ToolCallView[] } {
  if (decision.toolTrace === undefined) return { note: 'Tool calls were not recorded for this decision.', calls: [] }
  if (decision.toolTrace.length === 0) return { note: 'No tools were called.', calls: [] }
  return {
    note: null,
    calls: decision.toolTrace.map(call => ({ name: call.name, input: JSON.stringify(call.input), summary: call.summary })),
  }
}

export interface ResearchFindingView {
  id: string
  text: string
  // Where the passage sits: section, document, page and the record it names.
  place: string
}

// The findings a Teacher plan or revision was built beside, or null when it had none.
export function researchFindingsView(decision: Pick<AdminDecision, 'research'>): ResearchFindingView[] | null {
  if (!decision.research || decision.research.findings.length === 0) return null
  return decision.research.findings.map(finding => ({
    id: finding.id,
    text: finding.text,
    place: `§${finding.section} · ${finding.documentTitle}${finding.page === null ? '' : `, p. ${finding.page}`} · module ${finding.moduleId} · record ${finding.record}`,
  }))
}

// The agent behind a decision, named as the student sees it.
export function agentText(agent: DecisionAgent): string {
  if (agent === 'teacher') return 'Teacher agent'
  if (agent === 'interviewer') return 'Interviewer'
  return 'Co-learner agent'
}

// The student behind a decision as the Administrator knows them: their Student number, or
// "Deleted student" once they are gone. Null when the decision was read without the lookup.
export function studentNumberText(decision: Pick<AdminDecision, 'studentNumber'>): string | null {
  if (decision.studentNumber === undefined) return null
  return decision.studentNumber ?? 'Deleted student'
}

// What a worded Copy ID button copies, for its accessible name: whose student ID it is.
export function copyIdLabel(decision: Pick<AdminDecision, 'studentNumber'>): string {
  if (decision.studentNumber) return `student ID of ${decision.studentNumber}`
  if (decision.studentNumber === null) return 'student ID of a deleted student'
  return 'student ID'
}

type MasteryPick = Pick<AdminDecision, 'masteries' | 'unlockedModuleIds'>

// The average mastery across the modules a decision read, to two places; a dash when it read none.
export function averageMasteryText(decision: Pick<AdminDecision, 'masteries'>): string {
  if (!decision.masteries.length) return '—'
  const sum = decision.masteries.reduce((total, item) => total + item.mastery, 0)
  return (sum / decision.masteries.length).toFixed(2)
}

// How many modules were open, out of those whose mastery was read.
export function unlockedText({ masteries, unlockedModuleIds }: MasteryPick): string {
  return masteries.length ? `${unlockedModuleIds.length}/${masteries.length}` : String(unlockedModuleIds.length)
}

// What the mastery strip shows, in one sentence for a screen reader.
export function masterySentence(decision: MasteryPick): string {
  const total = decision.masteries.length
  const open = decision.unlockedModuleIds.length
  if (!total) return open ? `${open} ${open === 1 ? 'module' : 'modules'} unlocked, mastery not read.` : 'No module mastery recorded.'
  const unit = total === 1 ? 'module' : 'modules'
  return `${decision.unlockedModuleIds.length} of ${total} ${unit} unlocked, average mastery ${averageMasteryText(decision)}.`
}

// The commit recorded on a decision. One from before code versions were kept reads as not recorded.
export function codeVersionText(version: string | null | undefined): string {
  return version ? version : 'not recorded'
}

// The course history entry in force when the decision was recorded.
export function courseHistoryText(id: number | null | undefined): string {
  return id == null ? 'not recorded' : String(id)
}

// The Decisions filters that narrow the decisions already read, so they apply as they change
// without a new request. An empty value means any.
export interface DecisionFilters {
  agent: '' | DecisionAgent
  move: string
  shield: '' | 'on' | 'off'
}

export function filterDecisions<T extends Pick<AdminDecision, 'agent' | 'proposedMove' | 'verifyShieldOn'>>(
  decisions: readonly T[],
  filters: DecisionFilters,
): T[] {
  return decisions.filter(decision =>
    (!filters.agent || decision.agent === filters.agent)
    && (!filters.move || decision.proposedMove === filters.move)
    && (!filters.shield || decision.verifyShieldOn === (filters.shield === 'on')))
}

// The first broken decision in the hash chain and why it broke (see the decision log store).
// What happened, in one line: the decision that was edited, or the ones that went missing.
export function chainBreakTitle(chain: AdminChainBreak): string {
  const { firstBrokenId: id, reason, previousId } = chain
  if (reason === 'edited') return `Decision #${id} was edited`
  if (previousId === null) return `Decisions before #${id} were deleted`
  const firstMissing = previousId + 1
  const lastMissing = id - 1
  if (lastMissing < firstMissing) return `Decision #${previousId} was rewritten`
  return firstMissing === lastMissing
    ? `Decision #${firstMissing} was deleted`
    : `Decisions #${firstMissing}–#${lastMissing} were deleted`
}

// The link that failed, and what that leaves unverified, in one line under the title.
export function chainBreakDetail(chain: AdminChainBreak): string {
  const { firstBrokenId: id, reason, previousId } = chain
  const unverified = `Decisions from #${id} on are unverified.`
  if (reason === 'edited') return `Its content no longer matches its hash. ${unverified}`
  if (previousId === null) return `#${id} is now the first decision but does not start the chain. ${unverified}`
  return `#${id} no longer links back to #${previousId}. ${unverified}`
}
