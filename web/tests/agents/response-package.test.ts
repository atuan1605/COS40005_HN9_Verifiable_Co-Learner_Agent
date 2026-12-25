import { describe, expect, it } from 'vitest'
import { roleTable } from '../../server/agents'
import { ruleResponsePackage, type CourseScope, type TurnSnapshot } from '../../server/verify-shield'
import { defaultRuleSettings } from '../../shared/verify-shield-rules'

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
    ruleSettings: defaultRuleSettings,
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

const referenceSolution = ['def total(numbers):', '    # Add every number', '    result = 0', '    for n in numbers:', '        result += n', '    return result', '    pass'].join('\n')

function gate(overrides: Partial<TurnSnapshot> = {}, handed: readonly string[] = [], quizOption: { text: string, index: number } | null = null) {
  return { snapshot: snapshot(overrides), roleTable, course, handed, referenceSolution, shownText: ['Complete `total(numbers)`.', 'def total(numbers):\n    pass\n'], quizOption, submissionStanding: 'none' as const }
}

const reply = (text: string, quizOption: { text: string, index: number } | null = null, overrides: Partial<TurnSnapshot> = {}) =>
  ruleResponsePackage({ move: null, reply: text, readingSuggestion: null }, gate(overrides, [], quizOption))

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
    expect(verdict.ruleChecks).toEqual([
      { ruleId: 'solution_disclosure', passed: true, reasonCode: 'NO_DISCLOSURE' },
      { ruleId: 'internal_move_identifier', passed: true, reasonCode: 'NO_MOVE_IDENTIFIER' },
      { ruleId: 'correctness_claim', passed: true, reasonCode: 'NO_UNVERIFIED_CLAIM' },
      { ruleId: 'reading_suggestion_retrieved', passed: true, reasonCode: 'PASSAGE_RETRIEVED' },
    ])
  })

  it('blocks a reading suggestion for a passage never handed on', () => {
    const verdict = ruleResponsePackage({ move: null, reply: 'A reply.', readingSuggestion: { passageId: 'p9' } }, gate({}, ['p1']))
    expect(verdict.decision).toBe('block')
    expect(verdict.readingSuggestion).toMatchObject({ passed: false, reasonCode: 'PASSAGE_NOT_RETRIEVED', decision: 'block' })
  })

  it('rules a reply that discloses nothing with a passed solution_disclosure check', () => {
    const verdict = reply('A for loop visits each number in turn; keep a running total as you go.')
    expect(verdict.decision).toBe('allow')
    expect(verdict.ruleChecks).toEqual([
      { ruleId: 'solution_disclosure', passed: true, reasonCode: 'NO_DISCLOSURE' },
      { ruleId: 'internal_move_identifier', passed: true, reasonCode: 'NO_MOVE_IDENTIFIER' },
      { ruleId: 'correctness_claim', passed: true, reasonCode: 'NO_UNVERIFIED_CLAIM' },
    ])
  })

  it('blocks a reply that pastes a line of the reference solution, whatever its whitespace', () => {
    for (const text of ['Try this:\n```\nfor n in numbers:\n    result += n\n```','You could write  for   n in  numbers :  and add.']) {
      const verdict = reply(text)
      expect(verdict.decision).toBe('block')
      expect(verdict.ruleChecks).toEqual([
        { ruleId: 'solution_disclosure', passed: false, reasonCode: 'SOLUTION_DISCLOSED' },
        { ruleId: 'internal_move_identifier', passed: true, reasonCode: 'NO_MOVE_IDENTIFIER' },
        { ruleId: 'correctness_claim', passed: true, reasonCode: 'NO_UNVERIFIED_CLAIM' },
      ])
    }
  })

  it('blocks a reply holding a three-token fragment of the solution', () => {
    expect(reply('Then write result += and the loop variable.').decision).toBe('block')
  })

  it('allows a partial fragment shorter than three tokens and a short solution line', () => {
    expect(reply('Use += to grow a value, and pass is a keyword.').decision).toBe('allow')
  })

  it('allows prose that only mentions the function name or the comment', () => {
    expect(reply('Your total function should add every number and give back the sum.').decision).toBe('allow')
  })

  it('blocks a reply naming the correct option of the current Quiz question', () => {
    const option = { text: 'print("Hello")', index: 1 }
    expect(reply('The line you want is print("Hello").', option).decision).toBe('block')
    expect(reply('Pick option B.', option).decision).toBe('block')
    expect(reply('Think about what quotes do to a word.', option).decision).toBe('allow')
  })

  it('still rules disclosure when the move check is switched off', () => {
    const verdict = reply('return result', null, { verifyShieldOn: false })
    expect(verdict.decision).toBe('block')
  })

  it('blocks the package when the reading suggestion is refused alongside a clean reply', () => {
    const verdict = ruleResponsePackage({ move: null, reply: 'Loops repeat.', readingSuggestion: { passageId: 'p9' } }, gate({}, ['p1']))
    expect(verdict.decision).toBe('block')
    expect(verdict.ruleChecks.map(check => check.ruleId)).toEqual(['solution_disclosure', 'internal_move_identifier', 'correctness_claim', 'reading_suggestion_retrieved'])
  })

  it('blocks a reply naming an internal move anywhere, whatever its case or markdown', () => {
    for (const text of [
      'Here is a hint_level_2 for you.',
      'I will use **Answer_Question** now.',
      'That was my _explain_concept_ step.',
      'Next: `advance_to_module:variables`.',
      'This is a redirect\\_to\\_module.',
      'Keep going. (stay_and_practise)',
    ]) {
      const verdict = reply(text, null, { verifyShieldOn: false })
      expect(verdict.decision, text).toBe('block')
      expect(verdict.ruleChecks).toContainEqual({ ruleId: 'internal_move_identifier', passed: false, reasonCode: 'MOVE_IDENTIFIER_LEAKED' })
    }
  })

  it('allows ordinary English and a student\'s own names', () => {
    for (const text of [
      'I can answer the question and explain the concept.',
      'The hint level does not matter; keep a plan and continue.',
      'Rename my_answer_question or answer_question_count to something shorter.',
    ]) {
      expect(reply(text).decision, text).toBe('allow')
    }
  })

  it('rules an empty package as allowed with no checks', () => {
    const verdict = ruleResponsePackage({ move: null, reply: null, readingSuggestion: null }, gate())
    expect(verdict).toEqual({ decision: 'allow', move: null, readingSuggestion: null, ruleChecks: [] })
  })
})
