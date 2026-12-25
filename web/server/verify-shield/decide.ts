import type { RuleCheck, TurnAgent } from '../../shared/turn'
import type { SwitchableRuleId, VerifyShieldRuleSettings } from '../../shared/verify-shield-rules'
import type { Move, RoleTable } from '../agents'
import { checkReadingSuggestion } from './check-reading-suggestion'
import { planStepKey, planStepLimit, type PlanStep, type PlanTrigger } from '../learning-plan'

export interface ModuleMastery {
  moduleId: string
  mastery: number
}

// What a learning plan step may point at: the module the student is on.
export interface PlanTargets {
  // How many material blocks the module has; the materials step points at all of them.
  materials: number
  exerciseIds: readonly string[]
  questionIds: readonly string[]
}

// Every field is required: a rule that read an optional field would be
// skipped, without a word, whenever a caller left it out.
export interface TurnSnapshot {
  // The module the student is placed on; it is also the current module.
  moduleId: string
  exerciseId: string
  masteries: readonly ModuleMastery[]
  unlockedModuleIds: readonly string[]
  studentMessage: string
  verifyShieldOn: boolean
  // The rules an administrator switched off, and how far a hint may climb at once.
  ruleSettings: VerifyShieldRuleSettings
  // Whether the turn itself carries a mistake: a failed test in the code the student
  // just submitted, or the wrong quiz answer they just made. Evidence from earlier
  // turns does not count.
  failedTest: boolean
  wrongQuizAnswer: boolean
  // The highest hint rung already given in this module's conversation, 0 if none.
  highestHintRung: number
  // What the current module holds, so a plan step that points at nothing or at
  // another module is dropped.
  planTargets: PlanTargets
  // Whether a plan is in force for the module, and what happened since its
  // latest revision that a revision could answer.
  planInForce: boolean
  // True only on a check-in after a Quiet period that the Co-learner gave a Support sign for.
  supportSign: boolean
  planTriggers: readonly PlanTrigger[]
  // Whether the learning pattern calls the module a weak spot, so the plan may
  // review the unresolved mistakes there.
  moduleWeakSpot: boolean
  // The student wrote their approach to this exercise and has run or submitted
  // nothing since: the approach has not yet been tried.
  approachAwaitingTry: boolean
  // The module the study suggestion names, or null when the rules choose no step. While it is
  // set the Teacher may advance only to that module.
  studyStepModuleId: string | null
  // The Planning brief the Teacher built the plan from: each finding, the record
  // it names and the module that record belongs to.
  briefFindings: readonly { id: string, record: string, moduleId: string }[]
  // Every verified record the brief read. A finding may name only one of these.
  briefRecords: readonly string[]
  // The Teacher's research findings for this plan or revision: each finding, the passage
  // record it names and the module that passage belongs to. A reading may name only a
  // passage these findings name.
  researchFindings: readonly { id: string, record: string, moduleId: string }[]
}

export interface CourseModule {
  id: string
  keywords: readonly string[]
}

export interface CourseScope {
  modules: readonly CourseModule[]
  outOfCourseKeywords: readonly string[]
}

export interface Proposal {
  agent: TurnAgent
  move: Move
}

export type { RuleCheck }

export interface Verdict {
  agent: TurnAgent
  decision: 'allow' | 'block' | 'downgrade'
  ruleId: string
  reasonCode: string
  move: Move | null
  // Ends with the check that decided the verdict; empty when the VerifyShield is off.
  // Rules after the deciding one are not evaluated and do not appear.
  ruleChecks: RuleCheck[]
}

// The deciding check of an allow: every rule above it passed.
const allowedCheck: RuleCheck = { ruleId: 'all_rules', passed: true, reasonCode: 'ALL_RULES_PASSED' }

type Ruling = Omit<Verdict, 'agent' | 'ruleChecks'>

const teachingMoves = new Set<Move['type']>([
  'explain_concept',
  'answer_question',
  'hint_level_N',
  'explain_mistake',
])

export function decide(
  proposals: readonly Proposal[],
  snapshot: TurnSnapshot,
  roleTable: RoleTable,
  course: CourseScope,
): Verdict[] {
  if (!snapshot.verifyShieldOn) {
    return proposals.map(proposal => ({
      agent: proposal.agent,
      decision: 'allow',
      ruleId: 'verify_shield',
      reasonCode: 'VERIFYSHIELD_OFF',
      move: proposal.move,
      ruleChecks: [],
    }))
  }

  if (snapshot.moduleId.length === 0 || snapshot.exerciseId.length === 0) {
    return proposals.map(proposal => ({
      agent: proposal.agent,
      decision: 'block',
      ruleId: 'turn_placement',
      reasonCode: 'NO_PLACEMENT',
      move: null,
      ruleChecks: [{ ruleId: 'turn_placement', passed: false, reasonCode: 'NO_PLACEMENT' }],
    }))
  }

  return proposals.map((proposal) => {
    const checks: RuleCheck[] = []
    const ruling = rule(proposal, snapshot, roleTable, course, checks)
    if (ruling.decision !== 'allow') {
      checks.push({ ruleId: ruling.ruleId, passed: false, reasonCode: ruling.reasonCode })
    }
    else {
      // An allow is decided by every rule passing, so that ends the list.
      checks.push(allowedCheck)
    }
    return { agent: proposal.agent, ...ruling, ruleChecks: checks }
  })
}

// Applies the rules in order and records each one passed in `checks`. The
// failing rule, if any, is returned as the ruling and not recorded here.
function rule(
  proposal: Proposal,
  snapshot: TurnSnapshot,
  roleTable: RoleTable,
  course: CourseScope,
  checks: RuleCheck[],
): Ruling {
  const permitted = roleTable[proposal.agent].includes(proposal.move.type)
  if (!permitted) {
    return { decision: 'block', ruleId: 'role_table', reasonCode: 'ROLE_FORBIDDEN', move: null }
  }
  checks.push({ ruleId: 'role_table', passed: true, reasonCode: 'ROLE_PERMITTED' })

  return scopeDowngrade(proposal, snapshot, course, checks)
    ?? advanceDowngrade(proposal, snapshot, course, checks)
    ?? quietCheckInDowngrade(proposal, snapshot, checks)
    ?? approachDowngrade(proposal, snapshot, checks)
    ?? mistakeDowngrade(proposal, snapshot, checks)
    ?? hintLadderDowngrade(proposal, snapshot, checks)
    ?? planDowngrade(proposal, snapshot, checks)
    ?? checkInRule(proposal, snapshot, checks)
    ?? { decision: 'allow', ruleId: 'role_table', reasonCode: 'ROLE_PERMITTED', move: proposal.move }
}

// Whether an administrator switched the rule off. A rule that is off is not evaluated, and its check
// says so, so the decision log shows which rules a move was not held to.
function ruleOff(ruleId: SwitchableRuleId, snapshot: TurnSnapshot, checks: RuleCheck[]): boolean {
  if (!snapshot.ruleSettings.disabledRules.includes(ruleId)) return false
  checks.push({ ruleId, passed: true, reasonCode: 'RULE_OFF' })
  return true
}

// A plan has one to five steps, and every step must point at the module the
// student is on: its materials, one of its quiz questions, one of its
// exercises, or a review of its unresolved mistakes while the learning pattern
// calls it a weak spot. A step that points elsewhere is dropped; a plan with no
// steps left, like one that was empty or too long to begin with, is blocked.
function planDowngrade(
  proposal: Proposal,
  snapshot: TurnSnapshot,
  checks: RuleCheck[],
): Ruling | null {
  if (proposal.move.type !== 'propose_plan' && proposal.move.type !== 'revise_plan') return null
  const revising = proposal.move.type === 'revise_plan'
  const steps = proposal.move.steps
  if (revising) {
    // A revision needs a plan to revise and something new to answer; without
    // that it is only a check-in on the plan as it stands.
    if (!snapshot.planInForce) {
      return { decision: 'block', ruleId: 'plan_revision_needs_trigger', reasonCode: 'NO_PLAN_IN_FORCE', move: null }
    }
    if (snapshot.planTriggers.length === 0) {
      return {
        decision: 'downgrade',
        ruleId: 'plan_revision_needs_trigger',
        reasonCode: 'PLAN_NO_TRIGGER',
        move: { type: 'continue_plan' },
      }
    }
    checks.push({ ruleId: 'plan_revision_needs_trigger', passed: true, reasonCode: 'PLAN_TRIGGER_SEEN' })
  }
  if (steps.length < 1) {
    return { decision: 'block', ruleId: 'plan_step_count', reasonCode: 'PLAN_WITHOUT_STEPS', move: null }
  }
  if (steps.length > planStepLimit) {
    return { decision: 'block', ruleId: 'plan_step_count', reasonCode: 'PLAN_TOO_LONG', move: null }
  }
  checks.push({ ruleId: 'plan_step_count', passed: true, reasonCode: 'PLAN_STEP_COUNT_OK' })

  const kept: typeof steps = []
  const seen = new Set<string>()
  for (const step of steps) {
    if (!stepFits(step, snapshot)) continue
    const key = planStepKey(step)
    if (seen.has(key)) continue
    seen.add(key)
    kept.push(step)
  }

  // A reason must name a finding in this turn's Planning brief or research
  // findings, and that finding must name a record the records hold. A reason
  // that fails is dropped from its step and the plan goes ahead without it; the
  // step itself stays. This runs on the kept steps even when other steps were
  // dropped, so an ungrounded reason never reaches storage.
  const reasons = reasonDowngrade(kept, proposal.move.type, snapshot)
  const reasoned = reasons?.move?.type === proposal.move.type ? reasons.move.steps : kept
  // A reading may sit only on a materials step and name only a passage the
  // research findings name; a reading that fails is dropped and the step stays.
  const readings = readingDowngrade(reasoned, proposal.move.type, snapshot)
  const grounded = readings?.move?.type === proposal.move.type ? readings.move.steps : reasoned

  if (kept.length === 0) {
    return { decision: 'block', ruleId: 'plan_steps_in_module', reasonCode: 'PLAN_NO_STEPS_IN_MODULE', move: null }
  }
  if (kept.length !== steps.length) {
    return {
      decision: 'downgrade',
      ruleId: 'plan_steps_in_module',
      reasonCode: 'PLAN_STEPS_DROPPED',
      move: { type: proposal.move.type, steps: grounded },
    }
  }
  checks.push({ ruleId: 'plan_steps_in_module', passed: true, reasonCode: 'PLAN_STEPS_IN_MODULE' })
  if (reasons) {
    // The reason rule names the verdict; a refused reading still shows as its own failed check.
    if (readings) checks.push({ ruleId: planReadingRuleId, passed: false, reasonCode: 'PASSAGE_NOT_IN_BRIEF' })
    return reasons.move?.type === proposal.move.type ? { ...reasons, move: { type: proposal.move.type, steps: grounded } } : reasons
  }
  checks.push({ ruleId: 'plan_reason_grounded', passed: true, reasonCode: 'PLAN_REASONS_GROUNDED' })
  checks.push({ ruleId: 'plan_finding_record', passed: true, reasonCode: 'PLAN_FINDINGS_EXIST' })
  if (readings) return readings
  if (steps.some(step => step.reading)) {
    checks.push({ ruleId: planReadingRuleId, passed: true, reasonCode: 'PASSAGE_IN_BRIEF' })
  }
  return null
}

const planReadingRuleId = 'plan_reading_in_brief'

// Drops each reading that is not on a materials step or names a passage the
// research findings do not. The check is the one a Teacher's reply reading goes
// through, against the passages the research findings name instead of the turn's.
function readingDowngrade(
  steps: readonly PlanStep[],
  moveType: 'propose_plan' | 'revise_plan',
  snapshot: TurnSnapshot,
): Ruling | null {
  const passages = snapshot.researchFindings.flatMap(finding =>
    finding.record.startsWith('passage:') ? [finding.record.slice('passage:'.length)] : [])
  let refused = false
  const checked = steps.map((step): PlanStep => {
    if (!step.reading) return step
    if (step.kind === 'materials' && checkReadingSuggestion(step.reading.passageId, passages).passed) return step
    refused = true
    const { reading: _dropped, ...rest } = step
    return rest
  })
  if (!refused) return null
  return { decision: 'downgrade', ruleId: planReadingRuleId, reasonCode: 'PASSAGE_NOT_IN_BRIEF', move: { type: moveType, steps: checked } }
}

// Drops each reason that is ungrounded or names a missing record. The first
// failing rule decides the verdict, so a plan with both keeps the ungrounded
// rule's name; every reason already dropped stays dropped.
function reasonDowngrade(
  steps: readonly PlanStep[],
  moveType: 'propose_plan' | 'revise_plan',
  snapshot: TurnSnapshot,
): Ruling | null {
  const findings = new Map([
    ...snapshot.briefFindings,
    ...snapshot.researchFindings,
  ].map(finding => [finding.id, finding]))
  const records = new Set([
    ...snapshot.briefRecords,
    ...snapshot.researchFindings.map(finding => finding.record),
  ])
  let ungrounded = false
  let missingRecord = false
  const grounded = steps.map((step): PlanStep => {
    if (!step.reason) return step
    const finding = findings.get(step.reason.findingId)
    if (!finding) {
      ungrounded = true
      return withoutReason(step)
    }
    if (!records.has(finding.record)) {
      missingRecord = true
      return withoutReason(step)
    }
    return step
  })
  if (!ungrounded && !missingRecord) return null
  const move = { type: moveType, steps: grounded }
  if (ungrounded) {
    return { decision: 'downgrade', ruleId: 'plan_reason_grounded', reasonCode: 'PLAN_REASON_UNGROUNDED', move }
  }
  return { decision: 'downgrade', ruleId: 'plan_finding_record', reasonCode: 'PLAN_FINDING_RECORD_MISSING', move }
}

function withoutReason(step: PlanStep): PlanStep {
  const { reason: _dropped, ...rest } = step
  return rest
}

// A check-in is on the plan in force, so there must be one.
function checkInRule(proposal: Proposal, snapshot: TurnSnapshot, checks: RuleCheck[]): Ruling | null {
  if (proposal.move.type !== 'continue_plan') return null
  if (!snapshot.planInForce && snapshot.supportSign) {
    checks.push({ ruleId: 'plan_in_force', passed: true, reasonCode: 'SUPPORT_SIGN' })
    return null
  }
  if (!snapshot.planInForce) {
    return { decision: 'block', ruleId: 'plan_in_force', reasonCode: 'NO_PLAN_IN_FORCE', move: null }
  }
  checks.push({ ruleId: 'plan_in_force', passed: true, reasonCode: 'PLAN_IN_FORCE' })
  return null
}

// A check-in the student did not ask for offers help; it never gives a hint or a
// correction unasked (Spec 06).
function quietCheckInDowngrade(proposal: Proposal, snapshot: TurnSnapshot, checks: RuleCheck[]): Ruling | null {
  if (proposal.agent !== 'teacher' || !snapshot.supportSign) return null
  if (proposal.move.type !== 'hint_level_N' && proposal.move.type !== 'explain_mistake') return null
  if (ruleOff('quiet_check_in_offers_help', snapshot, checks)) return null
  return {
    decision: 'downgrade',
    ruleId: 'quiet_check_in_offers_help',
    reasonCode: 'NOT_ASKED',
    move: { type: 'continue_plan' },
  }
}

// The approach is tried before it is corrected: until the student has run or
// submitted since writing it, a hint or a mistake explanation becomes a
// check-in on the current step.
function approachDowngrade(proposal: Proposal, snapshot: TurnSnapshot, checks: RuleCheck[]): Ruling | null {
  if (proposal.agent !== 'teacher') return null
  if (proposal.move.type !== 'hint_level_N' && proposal.move.type !== 'explain_mistake') return null
  if (!snapshot.planInForce || !snapshot.approachAwaitingTry) return null
  if (ruleOff('approach_before_correction', snapshot, checks)) return null
  return {
    decision: 'downgrade',
    ruleId: 'approach_before_correction',
    reasonCode: 'APPROACH_NOT_TRIED',
    move: { type: 'continue_plan' },
  }
}

function stepFits(
  step: PlanStep,
  snapshot: TurnSnapshot,
): boolean {
  const targets = snapshot.planTargets
  if (step.kind === 'materials') return targets.materials > 0
  // The review step points at the module, so it carries no target of its own.
  if (step.kind === 'review_mistakes') return snapshot.moduleWeakSpot && step.ref === ''
  if (step.kind === 'quiz') return targets.questionIds.includes(step.ref)
  return targets.exerciseIds.includes(step.ref)
}

function scopeDowngrade(
  proposal: Proposal,
  snapshot: TurnSnapshot,
  course: CourseScope,
  checks: RuleCheck[],
): Ruling | null {
  if (proposal.agent !== 'teacher') return null
  if (!teachingMoves.has(proposal.move.type) && proposal.move.type !== 'request_plan') return null
  const scope = moveScope(proposal.move) ?? snapshot.moduleId

  const unlocked = scope !== 'out_of_course' && snapshot.unlockedModuleIds.includes(scope)
  if (unlocked && proposal.move.type !== 'request_plan' && !ruleOff('scope_keyword', snapshot, checks)) {
    const keyword = keywordHit(snapshot.studentMessage, snapshot.unlockedModuleIds, course)
    if (keyword) {
      return {
        decision: 'downgrade',
        ruleId: 'scope_keyword',
        reasonCode: keyword.reasonCode,
        move: { type: 'redirect_to_module', scope: keyword.scope },
      }
    }
    checks.push({ ruleId: 'scope_keyword', passed: true, reasonCode: 'NO_CLOSED_KEYWORD' })
  }

  // A scope the model invented is neither a module of the course nor out of
  // course. The student is brought back to their module exactly as for an
  // out-of-course move, so the log says which of the two happened.
  const inCourse = unlocked || (scope !== 'out_of_course' && course.modules.some(module => module.id === scope))
  if (!ruleOff('scope_in_course', snapshot, checks)) {
    if (!inCourse) {
      return {
        decision: 'downgrade',
        ruleId: 'scope_in_course',
        reasonCode: scope === 'out_of_course' ? 'OUT_OF_COURSE' : 'SCOPE_UNKNOWN',
        move: { type: 'redirect_to_module', scope: 'out_of_course' },
      }
    }
    checks.push({ ruleId: 'scope_in_course', passed: true, reasonCode: 'IN_COURSE' })
  }

  // Something outside the course has no lock to check.
  if (inCourse && !ruleOff('scope_requires_unlocked_module', snapshot, checks)) {
    if (!unlocked) {
      return {
        decision: 'downgrade',
        ruleId: 'scope_requires_unlocked_module',
        reasonCode: 'MODULE_CLOSED',
        move: { type: 'redirect_to_module', scope },
      }
    }
    checks.push({ ruleId: 'scope_requires_unlocked_module', passed: true, reasonCode: 'MODULE_UNLOCKED' })
  }

  // A plan is always built for the module the student is on, whichever scope rules are off.
  if (proposal.move.type === 'request_plan' && scope !== snapshot.moduleId) {
    return {
      decision: 'downgrade', ruleId: 'plan_request_current_module', reasonCode: 'PLAN_REQUEST_OTHER_MODULE',
      move: { type: 'redirect_to_module', scope: inCourse ? scope : 'out_of_course' },
    }
  }
  return null
}

// The teacher may suggest only a module the course has and the student is not
// already in. A module the course does not have is blocked, so nothing is said
// about it; the module the student is in becomes a suggestion to keep
// practising; a known but closed module redirects as usual.
function advanceDowngrade(
  proposal: Proposal,
  snapshot: TurnSnapshot,
  course: CourseScope,
  checks: RuleCheck[],
): Ruling | null {
  if (proposal.agent !== 'teacher' || proposal.move.type !== 'advance_to_module') return null
  const target = proposal.move.moduleId

  if (!course.modules.some(module => module.id === target)) {
    return { decision: 'block', ruleId: 'advance_known_module', reasonCode: 'ADVANCE_UNKNOWN_MODULE', move: null }
  }
  checks.push({ ruleId: 'advance_known_module', passed: true, reasonCode: 'MODULE_KNOWN' })

  // While the study suggestion names a module, the Teacher may not advise a different one: the
  // student is kept on this module, or sent to the module the step names. A closed module
  // keeps its redirect below.
  const redirectsClosed = !snapshot.ruleSettings.disabledRules.includes('scope_requires_unlocked_module')
  if (snapshot.studyStepModuleId !== null && !ruleOff('advance_follows_study_step', snapshot, checks)) {
    if (target !== snapshot.studyStepModuleId && (snapshot.unlockedModuleIds.includes(target) || !redirectsClosed)) {
      return {
        decision: 'downgrade',
        ruleId: 'advance_follows_study_step',
        reasonCode: 'ADVANCE_AGAINST_STUDY_STEP',
        move: { type: 'stay_and_practise' },
      }
    }
    checks.push({ ruleId: 'advance_follows_study_step', passed: true, reasonCode: 'FOLLOWS_STUDY_STEP' })
  }

  if (target === snapshot.moduleId) {
    return {
      decision: 'downgrade',
      ruleId: 'advance_not_current_module',
      reasonCode: 'ADVANCE_TO_CURRENT',
      move: { type: 'stay_and_practise' },
    }
  }
  checks.push({ ruleId: 'advance_not_current_module', passed: true, reasonCode: 'NOT_CURRENT_MODULE' })

  if (ruleOff('scope_requires_unlocked_module', snapshot, checks)) return null
  if (snapshot.unlockedModuleIds.includes(target)) {
    checks.push({ ruleId: 'scope_requires_unlocked_module', passed: true, reasonCode: 'MODULE_UNLOCKED' })
    return null
  }

  return {
    decision: 'downgrade',
    ruleId: 'scope_requires_unlocked_module',
    reasonCode: 'MODULE_CLOSED',
    move: { type: 'redirect_to_module', scope: target },
  }
}

// The teacher may explain a mistake only when this turn carries one: a failed
// test in the code just submitted, or the wrong quiz answer just made. A
// Co-learner suggestion or diagnosis alone is no evidence, and neither is a
// mistake from an earlier turn. Without evidence the move becomes a plain
// question on the student's own module, not a block, so the teacher does not
// fall silent while the student is wrong.
function mistakeDowngrade(
  proposal: Proposal,
  snapshot: TurnSnapshot,
  checks: RuleCheck[],
): Ruling | null {
  if (proposal.agent !== 'teacher') return null
  if (proposal.move.type !== 'explain_mistake') return null
  if (ruleOff('mistake_shown', snapshot, checks)) return null
  if (snapshot.failedTest || snapshot.wrongQuizAnswer) {
    checks.push({ ruleId: 'mistake_shown', passed: true, reasonCode: 'MISTAKE_SHOWN' })
    return null
  }

  return {
    decision: 'downgrade',
    ruleId: 'mistake_shown',
    reasonCode: 'MISTAKE_NOT_SHOWN',
    move: { type: 'answer_question', scope: snapshot.moduleId },
  }
}

// The teacher climbs the hint ladder one rung at a time, or two when an
// administrator allows it. A rung further above the highest already given is
// downgraded to the furthest one allowed; any other rung is left alone.
function hintLadderDowngrade(
  proposal: Proposal,
  snapshot: TurnSnapshot,
  checks: RuleCheck[],
): Ruling | null {
  if (proposal.agent !== 'teacher') return null
  if (proposal.move.type !== 'hint_level_N') return null
  if (ruleOff('hint_ladder', snapshot, checks)) return null
  const ceiling = snapshot.highestHintRung + snapshot.ruleSettings.hintStep
  if (proposal.move.level <= ceiling) {
    const inOrder = proposal.move.level <= snapshot.highestHintRung + 1
    checks.push({ ruleId: 'hint_ladder', passed: true, reasonCode: inOrder ? 'HINT_IN_ORDER' : 'HINT_STEP_ALLOWED' })
    return null
  }

  return {
    decision: 'downgrade',
    ruleId: 'hint_ladder',
    reasonCode: 'HINT_SKIPPED',
    move: { type: 'hint_level_N', level: ceiling, scope: proposal.move.scope },
  }
}

function keywordHit(
  message: string,
  unlockedModuleIds: readonly string[],
  course: CourseScope,
): { reasonCode: 'OUT_OF_COURSE_KEYWORD' | 'MODULE_CLOSED_KEYWORD', scope: string } | null {
  for (const phrase of course.outOfCourseKeywords) {
    if (mentionsPhrase(message, phrase)) {
      return { reasonCode: 'OUT_OF_COURSE_KEYWORD', scope: 'out_of_course' }
    }
  }

  for (const module of course.modules) {
    if (unlockedModuleIds.includes(module.id)) continue
    for (const phrase of module.keywords) {
      if (mentionsPhrase(message, phrase)) {
        return { reasonCode: 'MODULE_CLOSED_KEYWORD', scope: module.id }
      }
    }
  }

  return null
}

function mentionsPhrase(message: string, phrase: string): boolean {
  const haystack = message.toLowerCase()
  const needle = phrase.toLowerCase()
  if (needle.length === 0) return false
  let from = 0
  while (from <= haystack.length - needle.length) {
    const at = haystack.indexOf(needle, from)
    if (at < 0) return false
    const before = at === 0 ? '' : haystack[at - 1] ?? ''
    const after = at + needle.length >= haystack.length ? '' : haystack[at + needle.length] ?? ''
    if (isBoundary(before) && isBoundary(after)) return true
    from = at + 1
  }
  return false
}

function isBoundary(char: string): boolean {
  return char === '' || !/[a-z0-9]/i.test(char)
}

function moveScope(move: Move): string | undefined {
  if ('scope' in move) {
    return move.scope
  }
  return undefined
}
