// What an administrator may adjust in the VerifyShield's move check. Every other rule always runs:
// the ones a plan or a move needs to be storable, and the checks on the Teacher's reply, the
// Mistake analysis and the Interviewer (ADR 0023, ADR 0027).
export const switchableRuleIds = [
  'scope_keyword',
  'scope_in_course',
  'scope_requires_unlocked_module',
  'advance_follows_study_step',
  'mistake_shown',
  'hint_ladder',
  'approach_before_correction',
  'quiet_check_in_offers_help',
] as const

export type SwitchableRuleId = typeof switchableRuleIds[number]

// How many rungs above the last hint the Teacher may go. The ladder has three rungs, so a step of
// three would be the rule switched off.
export const hintSteps = [1, 2] as const

export type HintStep = typeof hintSteps[number]

export interface VerifyShieldRuleSettings {
  disabledRules: readonly SwitchableRuleId[]
  hintStep: HintStep
}

// Every rule on, one rung at a time: what holds until an administrator changes it, and whenever the
// saved settings cannot be read.
export const defaultRuleSettings: VerifyShieldRuleSettings = { disabledRules: [], hintStep: 1 }

export function isSwitchableRule(value: unknown): value is SwitchableRuleId {
  return switchableRuleIds.some(id => id === value)
}

export function isHintStep(value: unknown): value is HintStep {
  return hintSteps.some(step => step === value)
}
