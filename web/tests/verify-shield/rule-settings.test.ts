import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { adjustableRules, fixedRules } from '../../app/admin/verify-shield-rules'
import { handleVerifyShieldRules } from '../../server/admin/verify-shield-rules'
import { roleTable, type Move } from '../../server/agents'
import { createMemoryVerifyShieldRuleStore, decide, ruleSettingsForTurn, type TurnSnapshot } from '../../server/verify-shield'
import { defaultRuleSettings, switchableRuleIds, type SwitchableRuleId } from '../../shared/verify-shield-rules'

const course = {
  modules: [{ id: 'strings', keywords: ['strings'] }, { id: 'loops', keywords: ['loops'] }, { id: 'lists', keywords: ['lists'] }],
  outOfCourseKeywords: ['pandas'],
}

function rule(move: Move, disabledRules: SwitchableRuleId[], overrides: Partial<TurnSnapshot> = {}, hintStep: 1 | 2 = 1) {
  return decide([{ agent: 'teacher', move }], {
    moduleId: 'loops', exerciseId: 'sum', masteries: [], unlockedModuleIds: ['strings', 'loops'],
    studentMessage: 'Help me.', verifyShieldOn: true, ruleSettings: { disabledRules, hintStep },
    failedTest: false, wrongQuizAnswer: false, highestHintRung: 0,
    planTargets: { materials: 1, exerciseIds: ['sum'], questionIds: [] },
    planInForce: false, supportSign: false, planTriggers: [], moduleWeakSpot: false, approachAwaitingTry: false,
    studyStepModuleId: null, briefFindings: [], briefRecords: [], researchFindings: [], ...overrides,
  }, roleTable, course)[0]!
}

describe('a rule an administrator switched off', () => {
  const cases: [SwitchableRuleId, Move, Partial<TurnSnapshot>][] = [
    ['scope_keyword', { type: 'explain_concept', scope: 'loops' }, { studentMessage: 'What is pandas?' }],
    ['scope_in_course', { type: 'explain_concept', scope: 'out_of_course' }, {}],
    ['scope_requires_unlocked_module', { type: 'explain_concept', scope: 'lists' }, {}],
    ['scope_requires_unlocked_module', { type: 'advance_to_module', moduleId: 'lists' }, {}],
    ['advance_follows_study_step', { type: 'advance_to_module', moduleId: 'strings' }, { studyStepModuleId: 'loops' }],
    ['mistake_shown', { type: 'explain_mistake', scope: 'loops' }, {}],
    ['hint_ladder', { type: 'hint_level_N', level: 3, scope: 'loops' }, {}],
    ['approach_before_correction', { type: 'hint_level_N', level: 1, scope: 'loops' }, { planInForce: true, approachAwaitingTry: true }],
    ['quiet_check_in_offers_help', { type: 'hint_level_N', level: 1, scope: 'loops' }, { supportSign: true }],
  ]
  it.each(cases)('%s lets %o through and leaves its mark in the checks', (ruleId, move, overrides) => {
    expect(rule(move, [], overrides)).toMatchObject({ decision: 'downgrade', ruleId })
    const verdict = rule(move, [ruleId], overrides)
    expect(verdict).toMatchObject({ decision: 'allow', move })
    expect(verdict.ruleChecks).toContainEqual({ ruleId, passed: true, reasonCode: 'RULE_OFF' })
  })

  it('leaves the other rules on', () => {
    expect(rule({ type: 'advance_to_module', moduleId: 'nowhere' }, [...switchableRuleIds])).toMatchObject({ decision: 'block', ruleId: 'advance_known_module' })
    expect(rule({ type: 'advance_to_module', moduleId: 'lists' }, ['scope_requires_unlocked_module'], { studyStepModuleId: 'loops' }))
      .toMatchObject({ decision: 'downgrade', ruleId: 'advance_follows_study_step' })
  })

  it.each([['lists', 'lists'], ['nowhere', 'out_of_course'], ['out_of_course', 'out_of_course']])('still never plans for %s', (scope, redirect) => {
    expect(rule({ type: 'request_plan', scope }, [...switchableRuleIds]))
      .toMatchObject({ ruleId: 'plan_request_current_module', move: { type: 'redirect_to_module', scope: redirect } })
  })
})

it('lets a hint climb two rungs when allowed', () => {
  const hint = (level: 1 | 2 | 3) => rule({ type: 'hint_level_N', level, scope: 'loops' }, [], {}, 2)
  expect(hint(2)).toMatchObject({ decision: 'allow' })
  expect(hint(2).ruleChecks).toContainEqual({ ruleId: 'hint_ladder', passed: true, reasonCode: 'HINT_STEP_ALLOWED' })
  expect(hint(3)).toMatchObject({ decision: 'downgrade', move: { level: 2 } })
})

it('keeps every rule on when the settings cannot be read', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  expect(await ruleSettingsForTurn({ read: async () => { throw new Error('down') }, save: async () => {} })).toEqual(defaultRuleSettings)
  log.mockRestore()
})

describe('the rules endpoint', () => {
  const rules = createMemoryVerifyShieldRuleStore()
  const send = (body: unknown, email: string | null = 'owner@example.com', store = rules) =>
    handleVerifyShieldRules({ email, adminEmails: 'owner@example.com', rules: store, body })

  it('switches a rule, sets the hint step and resets both', async () => {
    expect(await send({ event: 'read' })).toEqual(defaultRuleSettings)
    await send({ event: 'rule', ruleId: 'mistake_shown', enabled: false })
    expect(await send({ event: 'hintStep', hintStep: 2 })).toEqual({ disabledRules: ['mistake_shown'], hintStep: 2 })
    expect(await send({ event: 'rule', ruleId: 'mistake_shown', enabled: true })).toEqual({ disabledRules: [], hintStep: 2 })
    expect(await send({ event: 'reset' })).toEqual(defaultRuleSettings)
  })

  it('refuses a fixed rule, a bad value and anyone but the administrator', async () => {
    await expect(send({ event: 'rule', ruleId: 'solution_disclosure', enabled: false })).rejects.toMatchObject({ statusCode: 400 })
    await expect(send({ event: 'rule', ruleId: 'mistake_shown' })).rejects.toMatchObject({ statusCode: 400 })
    await expect(send({ event: 'hintStep', hintStep: 3 })).rejects.toMatchObject({ statusCode: 400 })
    await expect(send({ event: 'reset' }, 'an@example.com')).rejects.toMatchObject({ statusCode: 403 })
    await expect(send({ event: 'read' }, null)).rejects.toMatchObject({ statusCode: 401 })
    expect(await rules.read()).toEqual(defaultRuleSettings)
  })

  it('never saves over settings it could not read', async () => {
    const save = vi.fn()
    const broken = { read: async () => { throw new Error('down') }, save }
    await expect(send({ event: 'rule', ruleId: 'mistake_shown', enabled: false }, undefined, broken)).rejects.toThrow('down')
    expect(save).not.toHaveBeenCalled()
  })
})

it('lists every rule of the VerifyShield on the page', () => {
  const folder = new URL('../../server/verify-shield/', import.meta.url)
  const source = readdirSync(folder).map(name => readFileSync(new URL(name, folder), 'utf8')).join('\n')
  const ids = new Set([...source.matchAll(/(?:(?:ruleId: |^ {2}\w+: )(?='\w+',)|RuleId = )'([a-z]+(?:_[a-z]+)+)'/gm)].map(match => match[1]!))
  for (const id of ['verify_shield', 'all_rules']) ids.delete(id)
  const listed = [...adjustableRules, ...Object.values(fixedRules).flat()].map(item => item.id)
  expect([...ids].filter(id => !listed.includes(id as never))).toEqual([])
  expect(listed.filter(id => !ids.has(id))).toEqual([])
  expect(adjustableRules.map(item => item.id).sort()).toEqual([...switchableRuleIds].sort())
})
