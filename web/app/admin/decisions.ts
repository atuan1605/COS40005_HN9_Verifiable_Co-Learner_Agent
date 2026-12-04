// What the administrator's pages read from the admin endpoint, and how the
// verdict drawer turns a decision's rule checks into plain English.

import type { Campus } from '#shared/campus'
import type { ModelSettingsView } from '#shared/model-settings'
import type { StaffAccessEntry } from '#shared/staff-review'
import type { CoLearnerRunOverview } from '#shared/co-learner-run-log'
import type { TeacherRunOverview } from '#shared/teacher-run-log'
import { maxToolSteps, type DecisionAgent, type DecisionVerdict, type ResearchFindings, type RetrievalRecord, type RuleCheck, type ToolCallRecord } from '#shared/turn'

export type RuleCheckView = RuleCheck

export interface DecisionView {
  time: string
  studentId: string
  // The student's Student number, looked up when the log is read; null once the student is deleted.
  // Absent when the student directory could not be read, so the number is unknown.
  studentNumber?: string | null
  turnId: string
  agent: DecisionAgent
  proposedMove: string
  proposedScope: string | null
  // 'ruled' when the VerifyShield ruled on a move; 'step_cap' when the Teacher reached its step cap
  // first, which carries no verdict, rule or reason; 'search_failed' when the Teacher's passage
  // search failed, which carries no verdict or rule and hands nothing on.
  outcome: 'ruled' | 'step_cap' | 'search_failed'
  verdict: DecisionVerdict | null
  ruledMove: string | null
  ruledScope: string | null
  ruleId: string | null
  reasonCode: string | null
  masteries: readonly { moduleId: string, mastery: number }[]
  unlockedModuleIds: readonly string[]
  verifyShieldOn: boolean
  masteryThreshold: number
  // Absent on a decision recorded before rule checks were kept.
  ruleChecks?: readonly RuleCheckView[]
  // The tools the agent called before its move. Absent on a decision recorded before tool
  // calls were kept.
  toolTrace?: readonly ToolCallRecord[]
  // The commit the server was running, and the course history entry in force.
  // Absent on a decision recorded before they were kept.
  codeVersion?: string | null
  courseHistoryId?: number | null
  // The Planning brief a Co-learner decision wrote. Absent on every other decision.
  brief?: {
    findings: readonly { id: string, record: string, moduleId: string, text: string }[]
    records: readonly string[]
  }
  // What a Teacher retrieval read and handed on. Absent on every other decision.
  retrieval?: RetrievalRecord
  // The findings a Teacher plan or revision was built beside. Absent when the plan had no
  // passage behind it and on every other decision.
  research?: ResearchFindings
}

export interface AdminStudentView {
  id: string
  displayName: string
  studentNumber: string
  email: string
  campus: Campus | null
}

export interface AdminPayload {
  model: ModelSettingsView
  verifyShieldOn: boolean
  // The Asynchronous Co-learner switch (ADR 0025).
  asyncCoLearnerOn: boolean
  learningEventQueue: { depth: number, oldestAgeSeconds: number | null, deadLetters: number } | null
  learningEventQueueMessage: string | null
  decisions: DecisionView[]
  // Why the student filter found nothing, when it named a Student number nobody has; otherwise null.
  decisionFilterMessage: string | null
  // Verified, or the first decision that no longer matches its hash or the one before it; the
  // decision is null when that row could not be read back.
  chain: { status: 'verified' } | ({ status: 'broken', decision: DecisionView | null } & ChainBreakView)
  students: AdminStudentView[]
  staffAccess: StaffAccessEntry[]
  coLearnerRuns: CoLearnerRunOverview
  teacherRuns: TeacherRunOverview
}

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
  HINT_SKIPPED: 'The hint skipped a rung of the hint ladder.',
  evidence_matches: "The analysis is about this student's own verified failure in this module.",
  evidence_mismatch: 'The analysis does not match the student, module or failure it was asked about.',
  schema_valid: "The Co-learner's output has the shape of a Mistake analysis.",
  schema_invalid: "The Co-learner's output is not a valid Mistake analysis.",
  all_observations_passed: 'Every observation is plain prose about the evidence and reveals no answer.',
  observations_trimmed: 'Some observations quoted code, the reference solution or the answer, and were removed.',
  no_observation_passed: 'No observation passed: each quoted code, the reference solution or the answer.',
  PASSAGE_RETRIEVED: 'The Teacher\'s reading suggestion names a passage the Teacher retrieved this turn.',
  PASSAGE_NOT_RETRIEVED: 'The Teacher\'s reading suggestion named a passage not retrieved this turn, so it was refused and the reply went out without it.',
  NO_SUGGESTION: 'The Teacher retrieved passages and suggested no reading.',
  NO_PASSAGE_ABOVE_THRESHOLD: 'No passage passed the threshold, so the Teacher answered without passages or a suggestion.',
  PASSAGE_IN_BRIEF: 'Every reading on a plan step is on a materials step and names a passage of the Planning brief or the research findings.',
  PASSAGE_NOT_IN_BRIEF: 'A plan step\'s reading was not on a materials step or named a passage outside the Planning brief or the research findings, so the reading was dropped and the step stayed.',
  BRIEF_FROM_RECORDS: 'The Co-learner wrote the brief from the student\'s verified records across the unlocked modules.',
  PLAN_REASONS_GROUNDED: 'Every plan step reason names a finding of this turn\'s Planning brief or research findings.',
  PLAN_FINDINGS_EXIST: 'Every finding a reason names is one the brief read or the research found.',
  PLAN_REASON_UNGROUNDED: 'A plan step named a reason that is not a finding of this turn\'s brief or research findings, so the reason was dropped and the step stayed.',
  PLAN_FINDING_RECORD_MISSING: 'A finding a reason named is not on the records the brief read or the research found, so the reason was dropped and the step stayed.',
}

export function reasonText(reasonCode: string): string {
  return reasons[reasonCode] ?? reasonCode
}

// What the decision table shows in the verdict column: the verdict (with a downgrade's move), or
// the step cap or the failed search, neither of which is a verdict.
export function outcomeText(decision: Pick<DecisionView, 'outcome' | 'verdict' | 'ruledMove' | 'ruledScope'>): string {
  if (decision.outcome === 'search_failed') return searchFailedText
  if (decision.outcome === 'step_cap' || !decision.verdict) return 'step cap'
  if (decision.verdict !== 'downgrade' || !decision.ruledMove) return decision.verdict
  const scope = decision.ruledScope ? ` · ${decision.ruledScope}` : ''
  return `downgrade → ${decision.ruledMove}${scope}`
}

export const searchFailedText = 'search failed — nothing handed to the Teacher'

const searchFailedNote = 'The passage search failed, so nothing was handed to the Teacher and the VerifyShield had nothing to rule on. The Teacher replied from no passages.'

const stepCapNote = `The Teacher reached its ${maxToolSteps}-step limit before proposing a move, so it said nothing and the VerifyShield had nothing to rule on.`

export interface DrawerCheck {
  ruleId: string
  passed: boolean
  reason: string
  deciding: boolean
}

export function drawerChecks(decision: Pick<DecisionView, 'outcome' | 'ruleId' | 'reasonCode' | 'verdict' | 'verifyShieldOn' | 'ruleChecks'>): {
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
export function toolCallsView(decision: Pick<DecisionView, 'toolTrace'>): { note: string | null, calls: ToolCallView[] } {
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
export function researchFindingsView(decision: Pick<DecisionView, 'research'>): ResearchFindingView[] | null {
  if (!decision.research || decision.research.findings.length === 0) return null
  return decision.research.findings.map(finding => ({
    id: finding.id,
    text: finding.text,
    place: `§${finding.section} · ${finding.documentTitle}${finding.page === null ? '' : `, p. ${finding.page}`} · module ${finding.moduleId} · record ${finding.record}`,
  }))
}

// The agent behind a decision, named as the student sees it.
export function agentText(agent: DecisionAgent): string {
  if (agent === 'teacher') return 'Teacher'
  if (agent === 'co_learner') return 'Co-learner'
  return 'Former assistant'
}

// The student behind a decision as the Administrator knows them: their Student number, or
// "Deleted student" once they are gone. Null when the decision was read without the lookup.
export function studentNumberText(decision: Pick<DecisionView, 'studentNumber'>): string | null {
  if (decision.studentNumber === undefined) return null
  return decision.studentNumber ?? 'Deleted student'
}

// What a worded Copy ID button copies, for its accessible name: whose student ID it is.
export function copyIdLabel(decision: Pick<DecisionView, 'studentNumber'>): string {
  if (decision.studentNumber) return `student ID of ${decision.studentNumber}`
  if (decision.studentNumber === null) return 'student ID of a deleted student'
  return 'student ID'
}

type MasteryPick = Pick<DecisionView, 'masteries' | 'unlockedModuleIds'>

// The average mastery across the modules a decision read, to two places; a dash when it read none.
export function averageMasteryText(decision: Pick<DecisionView, 'masteries'>): string {
  if (!decision.masteries.length) return '—'
  const sum = decision.masteries.reduce((total, item) => total + item.mastery, 0)
  return (sum / decision.masteries.length).toFixed(2)
}

// What the mastery strip shows, in one sentence for a screen reader.
export function masterySentence(decision: MasteryPick): string {
  const total = decision.masteries.length
  if (!total) return 'No module mastery recorded.'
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

export function filterDecisions<T extends Pick<DecisionView, 'agent' | 'proposedMove' | 'verifyShieldOn'>>(
  decisions: readonly T[],
  filters: DecisionFilters,
): T[] {
  return decisions.filter(decision =>
    (!filters.agent || decision.agent === filters.agent)
    && (!filters.move || decision.proposedMove === filters.move)
    && (!filters.shield || decision.verifyShieldOn === (filters.shield === 'on')))
}

// The first broken decision in the hash chain and why it broke (see the decision log store).
export interface ChainBreakView {
  firstBrokenId: number
  reason: 'edited' | 'unlinked'
  previousId: number | null
}

// What happened, in one line: the decision that was edited, or the ones that went missing.
export function chainBreakTitle(chain: ChainBreakView): string {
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
export function chainBreakDetail(chain: ChainBreakView): string {
  const { firstBrokenId: id, reason, previousId } = chain
  const unverified = `Decisions from #${id} on are unverified.`
  if (reason === 'edited') return `Its content no longer matches its hash. ${unverified}`
  if (previousId === null) return `#${id} is now the first decision but does not start the chain. ${unverified}`
  return `#${id} no longer links back to #${previousId}. ${unverified}`
}
