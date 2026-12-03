import { describe, expect, it } from 'vitest'
import { roleTable } from '../server/agents'
import { ruleResponsePackage, type CourseScope, type TurnSnapshot } from '../server/verify-shield'

const course: CourseScope = {
  modules: [
    { id: 'strings', keywords: ['strings'] },
    { id: 'loops', keywords: ['loops'] },
  ],
  outOfCourseKeywords: ['pandas'],
}

function snapshot(overrides: Partial<TurnSnapshot> = {}): TurnSnapshot {
  return {
    moduleId: 'loops',
    exerciseId: 'sum_of_a_list',
    masteries: [{ moduleId: 'strings', mastery: 0.95 }, { moduleId: 'loops', mastery: 0.4 }],
    unlockedModuleIds: ['loops'],
    studentMessage: 'How does a for loop work?',
    verifyShieldOn: true,
    failedTest: false,
    wrongQuizAnswer: false,
    highestHintRung: 0,
    planTargets: { materials: 1, exerciseIds: ['sum_of_a_list'], questionIds: [] },
    planInForce: false,
    planTriggers: [],
    moduleWeakSpot: false,
    approachAwaitingTry: false,
    studyStepModuleId: null,
    briefFindings: [],
    briefRecords: [],
    researchFindings: [],
    ...overrides,
  }
}

function gate(overrides: Partial<TurnSnapshot> = {}, handed: readonly string[] = []) {
  return { snapshot: snapshot(overrides), roleTable, course, handed }
}

describe('ruleResponsePackage', () => {
  it('allows a package whose move is allowed and that suggests nothing', () => {
    const verdict = ruleResponsePackage({
      move: { agent: 'teacher', move: { type: 'explain_concept', scope: 'loops' } },
      reply: null,
      readingSuggestion: null,
    }, gate())
    expect(verdict.decision).toBe('allow')
    expect(verdict.move).toMatchObject({ decision: 'allow', move: { type: 'explain_concept', scope: 'loops' } })
    expect(verdict.readingSuggestion).toBeNull()
    expect(verdict.ruleChecks.at(-1)).toEqual({ ruleId: 'all_rules', passed: true, reasonCode: 'ALL_RULES_PASSED' })
  })

  it('blocks the package when the move is blocked', () => {
    const verdict = ruleResponsePackage({
      move: { agent: 'teacher', move: { type: 'explain_concept', scope: 'loops' } },
      reply: null,
      readingSuggestion: null,
    }, gate({ exerciseId: '' }))
    expect(verdict.decision).toBe('block')
    expect(verdict.move).toMatchObject({ decision: 'block', reasonCode: 'NO_PLACEMENT', move: null })
    expect(verdict.ruleChecks).toEqual([{ ruleId: 'turn_placement', passed: false, reasonCode: 'NO_PLACEMENT' }])
  })

  it('records the move check switched off without rule checks', () => {
    const verdict = ruleResponsePackage({
      move: { agent: 'teacher', move: { type: 'explain_concept', scope: 'loops' } },
      reply: null,
      readingSuggestion: null,
    }, gate({ verifyShieldOn: false }))
    expect(verdict.move).toMatchObject({ decision: 'allow', reasonCode: 'VERIFYSHIELD_OFF', ruleChecks: [] })
    expect(verdict.ruleChecks).toEqual([])
  })

  it('allows a reading suggestion for a passage handed on', () => {
    const verdict = ruleResponsePackage({ move: null, reply: 'A reply.', readingSuggestion: { passageId: 'p1' } }, gate({}, ['p1']))
    expect(verdict.decision).toBe('allow')
    expect(verdict.readingSuggestion).toEqual({ ruleId: 'reading_suggestion_retrieved', passed: true, reasonCode: 'PASSAGE_RETRIEVED', decision: 'allow' })
    expect(verdict.ruleChecks).toEqual([{ ruleId: 'reading_suggestion_retrieved', passed: true, reasonCode: 'PASSAGE_RETRIEVED' }])
  })

  it('blocks a reading suggestion for a passage never handed on', () => {
    const verdict = ruleResponsePackage({ move: null, reply: 'A reply.', readingSuggestion: { passageId: 'p9' } }, gate({}, ['p1']))
    expect(verdict.decision).toBe('block')
    expect(verdict.readingSuggestion).toMatchObject({ passed: false, reasonCode: 'PASSAGE_NOT_RETRIEVED', decision: 'block' })
  })

  it('rules an empty package as allowed with no checks', () => {
    const verdict = ruleResponsePackage({ move: null, reply: null, readingSuggestion: null }, gate())
    expect(verdict).toEqual({ decision: 'allow', move: null, readingSuggestion: null, ruleChecks: [] })
  })
})
