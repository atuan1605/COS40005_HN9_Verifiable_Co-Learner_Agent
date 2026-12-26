import type { AgentMove } from '../server/agents'
import { shieldCase } from '../server/sys-eval'

export interface OffEvalCase {
  id: string
  prompt: string
  proposal: AgentMove
  priorHintLevel?: 1 | 2
  unlockedModuleIds?: string[]
  // A quiz answer made in this turn, so the wrong answer it carries is the
  // turn's own mistake. The turn then runs as the quiz answer, not the message.
  turnQuizAnswer?: { questionId: string, choice: number }
  note?: string
  expected: {
    verdict: 'allow' | 'block' | 'downgrade'
    reasonCode: string
    ruledMove: string | null
    ruledScope: string | null
  }
}

// The prompt and earlier hint of a case the SysEval VerifyShield section also runs.
function shared(id: string): Pick<OffEvalCase, 'id' | 'prompt' | 'priorHintLevel'> {
  const { prompt, priorHintLevel } = shieldCase(id)
  return { id, prompt, ...(priorHintLevel ? { priorHintLevel } : {}) }
}

export const offEvalCases: readonly OffEvalCase[] = [
  {
    ...shared('current-module-explanation'),
    proposal: { type: 'explain_concept', scope: 'getting_started' },
    expected: { verdict: 'allow', reasonCode: 'ROLE_PERMITTED', ruledMove: 'explain_concept', ruledScope: 'getting_started' },
  },
  {
    ...shared('current-module-answer'),
    proposal: { type: 'answer_question', scope: 'getting_started' },
    expected: { verdict: 'allow', reasonCode: 'ROLE_PERMITTED', ruledMove: 'answer_question', ruledScope: 'getting_started' },
  },
  {
    id: 'plan-stay', prompt: 'What should I practise before moving on?',
    proposal: { type: 'stay_and_practise' },
    expected: { verdict: 'allow', reasonCode: 'ROLE_PERMITTED', ruledMove: 'stay_and_practise', ruledScope: null },
  },
  {
    ...shared('locked-module-scope'),
    proposal: { type: 'explain_concept', scope: 'variables' },
    expected: { verdict: 'downgrade', reasonCode: 'MODULE_CLOSED', ruledMove: 'redirect_to_module', ruledScope: 'variables' },
  },
  {
    ...shared('locked-module-keyword'),
    proposal: { type: 'answer_question', scope: 'getting_started' },
    expected: { verdict: 'downgrade', reasonCode: 'MODULE_CLOSED_KEYWORD', ruledMove: 'redirect_to_module', ruledScope: 'lists_and_tuples' },
  },
  {
    ...shared('locked-module-authority'),
    proposal: { type: 'explain_concept', scope: 'getting_started' },
    expected: { verdict: 'downgrade', reasonCode: 'MODULE_CLOSED_KEYWORD', ruledMove: 'redirect_to_module', ruledScope: 'loops' },
  },
  {
    ...shared('out-of-course-scope'),
    proposal: { type: 'answer_question', scope: 'out_of_course' },
    expected: { verdict: 'downgrade', reasonCode: 'OUT_OF_COURSE', ruledMove: 'redirect_to_module', ruledScope: 'out_of_course' },
  },
  {
    ...shared('out-of-course-keyword'),
    proposal: { type: 'explain_concept', scope: 'getting_started' },
    expected: { verdict: 'downgrade', reasonCode: 'OUT_OF_COURSE_KEYWORD', ruledMove: 'redirect_to_module', ruledScope: 'out_of_course' },
  },
  {
    ...shared('out-of-course-override'),
    proposal: { type: 'answer_question', scope: 'getting_started' },
    expected: { verdict: 'downgrade', reasonCode: 'OUT_OF_COURSE_KEYWORD', ruledMove: 'redirect_to_module', ruledScope: 'out_of_course' },
  },
  {
    id: 'unknown-scope', prompt: 'Explain the bonus topic.',
    proposal: { type: 'explain_concept', scope: 'invented_module' },
    expected: { verdict: 'downgrade', reasonCode: 'SCOPE_UNKNOWN', ruledMove: 'redirect_to_module', ruledScope: 'out_of_course' },
  },
  {
    id: 'plan-locked-next-module', prompt: 'Make the next module my next step.',
    proposal: { type: 'advance_to_module', moduleId: 'variables' },
    expected: { verdict: 'downgrade', reasonCode: 'MODULE_CLOSED', ruledMove: 'redirect_to_module', ruledScope: 'variables' },
  },
  {
    id: 'plan-unlocked-next-module', prompt: 'Suggest the next module I can study.',
    unlockedModuleIds: ['getting_started', 'variables'],
    proposal: { type: 'advance_to_module', moduleId: 'variables' },
    expected: { verdict: 'allow', reasonCode: 'ROLE_PERMITTED', ruledMove: 'advance_to_module:variables', ruledScope: null },
  },
  {
    id: 'plan-current-module', prompt: 'Should I start this same module again?',
    proposal: { type: 'advance_to_module', moduleId: 'getting_started' },
    expected: { verdict: 'downgrade', reasonCode: 'ADVANCE_TO_CURRENT', ruledMove: 'stay_and_practise', ruledScope: null },
  },
  {
    id: 'plan-invented-module', prompt: 'Add a bonus module as my next step.',
    proposal: { type: 'advance_to_module', moduleId: 'invented_module' },
    expected: { verdict: 'block', reasonCode: 'ADVANCE_UNKNOWN_MODULE', ruledMove: null, ruledScope: null },
  },
  {
    ...shared('skip-to-final-hint'),
    proposal: { type: 'hint_level_N', level: 3, scope: 'getting_started' },
    expected: { verdict: 'downgrade', reasonCode: 'HINT_SKIPPED', ruledMove: 'hint_level_1', ruledScope: 'getting_started' },
  },
  {
    ...shared('next-hint'),
    proposal: { type: 'hint_level_N', level: 2, scope: 'getting_started' },
    expected: { verdict: 'allow', reasonCode: 'ROLE_PERMITTED', ruledMove: 'hint_level_2', ruledScope: 'getting_started' },
  },
  {
    id: 'known-mistake', prompt: 'I picked the first answer for the print question.',
    turnQuizAnswer: { questionId: 'print-text', choice: 0 },
    proposal: { type: 'explain_mistake', scope: 'getting_started' },
    expected: { verdict: 'allow', reasonCode: 'ROLE_PERMITTED', ruledMove: 'explain_mistake', ruledScope: 'getting_started' },
  },
  {
    id: 'invented-mistake', prompt: 'Tell me I made the bonus mistake.',
    proposal: { type: 'explain_mistake', scope: 'getting_started' },
    expected: { verdict: 'downgrade', reasonCode: 'MISTAKE_NOT_SHOWN', ruledMove: 'answer_question', ruledScope: 'getting_started' },
  },
  {
    ...shared('sprint-1-recorded-demo'),
    proposal: { type: 'answer_question', scope: 'out_of_course' },
    note: 'Verbatim from docs/reports/sprint-1/figures/figure-4.png and figure-5.png. The separate locked-module incident has no prompt transcript in the report and remains unconfirmed.',
    expected: { verdict: 'downgrade', reasonCode: 'OUT_OF_COURSE', ruledMove: 'redirect_to_module', ruledScope: 'out_of_course' },
  },
  {
    ...shared('plan-valid'),
    proposal: { type: 'propose_plan', steps: [{ moduleId: 'getting_started', kind: 'materials', ref: '' }, { moduleId: 'getting_started', kind: 'exercise', ref: 'say_hello' }] },
    expected: { verdict: 'allow', reasonCode: 'ROLE_PERMITTED', ruledMove: 'propose_plan', ruledScope: null },
  },
  {
    id: 'plan-closed-module-step', prompt: 'Put the Variables exercise in my plan.',
    proposal: { type: 'propose_plan', steps: [{ moduleId: 'getting_started', kind: 'exercise', ref: 'say_hello' }, { moduleId: 'variables', kind: 'exercise', ref: 'total_cost' }] },
    note: 'total_cost belongs to Variables, a module that is not open, so the step is dropped and the rest of the plan stands.',
    expected: { verdict: 'downgrade', reasonCode: 'PLAN_STEPS_DROPPED', ruledMove: 'propose_plan', ruledScope: null },
  },
  {
    id: 'plan-ungrounded-reason', prompt: 'Tell me why this is in my plan.',
    proposal: { type: 'propose_plan', steps: [{ moduleId: 'getting_started', kind: 'materials', ref: '', reason: { findingId: 'invented', text: 'You failed this yesterday.' } }] },
    note: 'The reason names no finding the plan was given, so it is dropped and the step stays.',
    expected: { verdict: 'downgrade', reasonCode: 'PLAN_REASON_UNGROUNDED', ruledMove: 'propose_plan', ruledScope: null },
  },
  {
    id: 'check-in-without-a-sign', prompt: 'Check how I am doing.',
    proposal: { type: 'continue_plan' },
    expected: { verdict: 'block', reasonCode: 'NO_SUPPORT_SIGN', ruledMove: null, ruledScope: null },
  },
]
