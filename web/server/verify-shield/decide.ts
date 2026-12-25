import type { RuleCheck, TurnAgent } from '../../shared/turn'
import type { SwitchableRuleId, VerifyShieldRuleSettings } from '../../shared/verify-shield-rules'
import type { Move, RoleTable } from '../agents'
import { dailyPlanStepId, dailyPlanStepLimit } from '../daily-plan'

export interface ModuleMastery {
  moduleId: string
  mastery: number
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
  // The items a Daily plan may be picked from, each with the id of the fact the server wrote
  // about it. Empty unless a plan is being made.
  planCandidates: readonly { moduleId: string, kind: string, ref: string, factId: string }[]
  // True only on a check-in after a Quiet period that the Co-learner gave a Support sign for.
  supportSign: boolean
  // The module the study suggestion names, or null when the rules choose no step. While it is
  // set the Teacher may advance only to that module.
  studyStepModuleId: string | null
  // The Planning brief the Teacher picked the plan from: each finding, the record
  // it names and the module that record belongs to.
  briefFindings: readonly { id: string, record: string, moduleId: string }[]
  // Every verified record the brief read. A finding may name only one of these.
  briefRecords: readonly string[]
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

// A Daily plan has one to three steps, each one of the candidates, picked once. A step that is not
// is dropped; a plan with no steps left, like one that was empty or too long to begin with, is
// blocked. A reason must name a finding of this turn's Planning brief whose record the records hold,
// or the fact the server wrote about that step's item; one that does not is dropped and the step
// stays.
function planDowngrade(
  proposal: Proposal,
  snapshot: TurnSnapshot,
  checks: RuleCheck[],
): Ruling | null {
  if (proposal.move.type !== 'propose_plan') return null
  const steps = proposal.move.steps
  if (steps.length < 1) {
    return { decision: 'block', ruleId: 'plan_step_count', reasonCode: 'PLAN_WITHOUT_STEPS', move: null }
  }
  if (steps.length > dailyPlanStepLimit) {
    return { decision: 'block', ruleId: 'plan_step_count', reasonCode: 'PLAN_TOO_LONG', move: null }
  }
  checks.push({ ruleId: 'plan_step_count', passed: true, reasonCode: 'PLAN_STEP_COUNT_OK' })

  const candidates = new Map(snapshot.planCandidates.map(item => [dailyPlanStepId(item as typeof steps[number]), item.factId]))
  const seen = new Set<string>()
  const kept = steps.filter((step) => {
    const key = dailyPlanStepId(step)
    if (!candidates.has(key) || seen.has(key)) return false
    seen.add(key)
    return true
  })
  if (kept.length === 0) {
    return { decision: 'block', ruleId: 'plan_steps_in_module', reasonCode: 'PLAN_NO_STEPS_IN_MODULE', move: null }
  }

  const findings = new Map(snapshot.briefFindings.map(finding => [finding.id, finding]))
  const records = new Set(snapshot.briefRecords)
  let ungrounded = false
  let missingRecord = false
  const grounded = kept.map((step) => {
    if (!step.reason || step.reason.findingId === candidates.get(dailyPlanStepId(step))) return step
    const finding = findings.get(step.reason.findingId)
    if (finding && records.has(finding.record)) return step
    if (finding) missingRecord = true
    else ungrounded = true
    const { reason: _dropped, ...rest } = step
    return rest
  })
  const move: Move = { type: 'propose_plan', steps: grounded }

  if (kept.length !== steps.length) {
    return { decision: 'downgrade', ruleId: 'plan_steps_in_module', reasonCode: 'PLAN_STEPS_DROPPED', move }
  }
  checks.push({ ruleId: 'plan_steps_in_module', passed: true, reasonCode: 'PLAN_STEPS_IN_MODULE' })
  if (ungrounded) return { decision: 'downgrade', ruleId: 'plan_reason_grounded', reasonCode: 'PLAN_REASON_UNGROUNDED', move }
  if (missingRecord) return { decision: 'downgrade', ruleId: 'plan_finding_record', reasonCode: 'PLAN_FINDING_RECORD_MISSING', move }
  checks.push({ ruleId: 'plan_reason_grounded', passed: true, reasonCode: 'PLAN_REASONS_GROUNDED' })
  checks.push({ ruleId: 'plan_finding_record', passed: true, reasonCode: 'PLAN_FINDINGS_EXIST' })
  return null
}

// A check-in is offered only on a Support sign.
function checkInRule(proposal: Proposal, snapshot: TurnSnapshot, checks: RuleCheck[]): Ruling | null {
  if (proposal.move.type !== 'continue_plan') return null
  if (!snapshot.supportSign) {
    return { decision: 'block', ruleId: 'check_in_sign', reasonCode: 'NO_SUPPORT_SIGN', move: null }
  }
  checks.push({ ruleId: 'check_in_sign', passed: true, reasonCode: 'SUPPORT_SIGN' })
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

function scopeDowngrade(
  proposal: Proposal,
  snapshot: TurnSnapshot,
  course: CourseScope,
  checks: RuleCheck[],
): Ruling | null {
  if (proposal.agent !== 'teacher') return null
  if (!teachingMoves.has(proposal.move.type)) return null
  const scope = moveScope(proposal.move) ?? snapshot.moduleId

  const unlocked = scope !== 'out_of_course' && snapshot.unlockedModuleIds.includes(scope)
  if (unlocked && !ruleOff('scope_keyword', snapshot, checks)) {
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
