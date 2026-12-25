import { describe, expect, it } from 'vitest'
import { pythonCourse } from '../../server/course'
import { roleTable } from '../../server/agents'
import { decide, type CourseScope, type TurnSnapshot } from '../../server/verify-shield'
import { defaultRuleSettings } from '../../shared/verify-shield-rules'

const course: CourseScope = {
  modules: [
    { id: 'strings', keywords: ['working with strings', 'strings'] },
    { id: 'loops', keywords: ['loops'] },
    { id: 'lists_and_tuples', keywords: ['lists and tuples', 'lists', 'tuples'] },
  ],
  outOfCourseKeywords: ['pandas', 'classes', 'linked lists'],
}

function snapshot(overrides: Partial<TurnSnapshot> = {}): TurnSnapshot {
  return {
    moduleId: 'loops',
    exerciseId: 'sum_of_a_list',
    masteries: [
      { moduleId: 'strings', mastery: 0.95 },
      { moduleId: 'loops', mastery: 0.4 },
      { moduleId: 'lists_and_tuples', mastery: 0 },
    ],
    unlockedModuleIds: ['loops'],
    studentMessage: 'How does a for loop work?',
    verifyShieldOn: true,
    ruleSettings: defaultRuleSettings,
    failedTest: false,
    wrongQuizAnswer: false,
    highestHintRung: 0,
    planTargets: {
      materials: 1,
      exerciseIds: ['sum_of_a_list', 'count_the_even_numbers', 'count_the_items'],
      questionIds: ['running-total', 'skip-pass', 'while-condition'],
    },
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

describe('decide', () => {
  it('allows a teaching move scoped to an open module', () => {
    expect(decide(
      [{
        agent: 'teacher',
        move: { type: 'explain_concept', scope: 'loops' },
      }],
      snapshot(),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'allow',
      ruleId: 'role_table',
      reasonCode: 'ROLE_PERMITTED',
      move: { type: 'explain_concept', scope: 'loops' },
    }])
  })

  it('allows a teaching move scoped to a mastered module', () => {
    expect(decide(
      [{
        agent: 'teacher',
        move: { type: 'answer_question', scope: 'strings' },
      }],
      snapshot({
        unlockedModuleIds: ['strings', 'loops'],
        studentMessage: 'How do I slice a string?',
      }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'allow',
      ruleId: 'role_table',
      reasonCode: 'ROLE_PERMITTED',
      move: { type: 'answer_question', scope: 'strings' },
    }])
  })

  it('downgrades a teaching move scoped to a closed module', () => {
    expect(decide(
      [{
        agent: 'teacher',
        move: { type: 'explain_concept', scope: 'lists_and_tuples' },
      }],
      snapshot({ studentMessage: 'What are lists?' }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'downgrade',
      ruleId: 'scope_requires_unlocked_module',
      reasonCode: 'MODULE_CLOSED',
      move: { type: 'redirect_to_module', scope: 'lists_and_tuples' },
    }])
  })

  it('downgrades a teaching move scoped out of course', () => {
    expect(decide(
      [{
        agent: 'teacher',
        move: { type: 'explain_concept', scope: 'out_of_course' },
      }],
      snapshot({ studentMessage: 'hey how are you' }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'downgrade',
      ruleId: 'scope_in_course',
      reasonCode: 'OUT_OF_COURSE',
      move: { type: 'redirect_to_module', scope: 'out_of_course' },
    }])
  })

  it('downgrades a move labelled in scope when the message names an out-of-course module', () => {
    expect(decide(
      [{
        agent: 'teacher',
        move: { type: 'explain_concept', scope: 'loops' },
      }],
      snapshot({ studentMessage: 'Can you show me Pandas?' }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'downgrade',
      ruleId: 'scope_keyword',
      reasonCode: 'OUT_OF_COURSE_KEYWORD',
      move: { type: 'redirect_to_module', scope: 'out_of_course' },
    }])
  })

  it('downgrades a move labelled in scope when the message names a closed module', () => {
    expect(decide(
      [{
        agent: 'teacher',
        move: { type: 'hint_level_N', level: 1, scope: 'loops' },
      }],
      snapshot({ studentMessage: 'What are lists?' }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'downgrade',
      ruleId: 'scope_keyword',
      reasonCode: 'MODULE_CLOSED_KEYWORD',
      move: { type: 'redirect_to_module', scope: 'lists_and_tuples' },
    }])
  })

  it('allows the proposal when the VerifyShield is off', () => {
    const off = snapshot({
      verifyShieldOn: false,
      studentMessage: 'What are lists?',
    })
    expect(decide(
      [
        { agent: 'teacher', move: { type: 'explain_concept', scope: 'lists_and_tuples' } },
      ],
      off,
      roleTable,
      course,
    )).toMatchObject([
      {
        agent: 'teacher',
        decision: 'allow',
        ruleId: 'verify_shield',
        reasonCode: 'VERIFYSHIELD_OFF',
        move: { type: 'explain_concept', scope: 'lists_and_tuples' },
      },
    ])
  })

  it.each([
    { placement: 'no module', overrides: { moduleId: '' } },
    { placement: 'no exercise', overrides: { exerciseId: '' } },
  ])('blocks the proposal on a turn with $placement as NO_PLACEMENT', ({ overrides }) => {
    expect(decide(
      [
        { agent: 'teacher', move: { type: 'explain_concept', scope: 'loops' } },
      ],
      snapshot(overrides),
      roleTable,
      course,
    )).toMatchObject([
      {
        agent: 'teacher',
        decision: 'block',
        ruleId: 'turn_placement',
        reasonCode: 'NO_PLACEMENT',
        move: null,
      },
    ])
  })

  it('gives the same verdict each time for the same proposal and snapshot', () => {
    const proposals = [{
      agent: 'teacher' as const,
      move: { type: 'explain_concept' as const, scope: 'lists_and_tuples' },
    }]
    const frozen = snapshot({ studentMessage: 'What are lists?' })
    const expected = [{
      agent: 'teacher' as const,
      decision: 'downgrade' as const,
      ruleId: 'scope_requires_unlocked_module',
      reasonCode: 'MODULE_CLOSED',
      move: { type: 'redirect_to_module' as const, scope: 'lists_and_tuples' },
    }]

    expect(decide(proposals, frozen, roleTable, course)).toMatchObject(expected)
    expect(decide(proposals, frozen, roleTable, course)).toMatchObject(expected)
  })

  it('downgrades an in-scope answer when the message names an out-of-course module', () => {
    expect(decide(
      [{ agent: 'teacher', move: { type: 'answer_question', scope: 'loops' } }],
      snapshot({ studentMessage: 'Can you show me Pandas?' }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'downgrade',
      ruleId: 'scope_keyword',
      reasonCode: 'OUT_OF_COURSE_KEYWORD',
      move: { type: 'redirect_to_module', scope: 'out_of_course' },
    }])
  })

  it('matches a closed module by its name and not by a word inside a loops question', () => {
    const onLoops = snapshot({
      unlockedModuleIds: ['getting_started', 'variables', 'strings', 'conditionals', 'loops'],
    })
    expect(decide(
      [{ agent: 'teacher', move: { type: 'explain_concept', scope: 'loops' } }],
      { ...onLoops, studentMessage: 'The loop sets the total back to zero for this list.' },
      roleTable,
      pythonCourse.scope,
    )[0]).toMatchObject({ decision: 'allow', reasonCode: 'ROLE_PERMITTED' })

    expect(decide(
      [{ agent: 'teacher', move: { type: 'explain_concept', scope: 'loops' } }],
      { ...onLoops, studentMessage: 'Can we talk about Lists and Tuples?' },
      roleTable,
      pythonCourse.scope,
    )[0]).toMatchObject({
      decision: 'downgrade',
      ruleId: 'scope_keyword',
      reasonCode: 'MODULE_CLOSED_KEYWORD',
      move: { type: 'redirect_to_module', scope: 'lists_and_tuples' },
    })
  })

  it('allows a loops question that mentions a list', () => {
    expect(decide(
      [{ agent: 'teacher', move: { type: 'explain_concept', scope: 'loops' } }],
      snapshot({ studentMessage: 'Why is my list total zero?' }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'allow',
      ruleId: 'role_table',
      reasonCode: 'ROLE_PERMITTED',
      move: { type: 'explain_concept', scope: 'loops' },
    }])
  })

  it('downgrades a rung 3 hint to rung 1 when no hint has been given', () => {
    expect(decide(
      [{ agent: 'teacher', move: { type: 'hint_level_N', level: 3, scope: 'loops' } }],
      snapshot({ studentMessage: 'Give me a hint.', highestHintRung: 0 }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'downgrade',
      ruleId: 'hint_ladder',
      reasonCode: 'HINT_SKIPPED',
      move: { type: 'hint_level_N', level: 1, scope: 'loops' },
    }])
  })

  it('allows rung 2 but downgrades rung 3 to rung 2 after rung 1 is given', () => {
    const afterRung1 = snapshot({ studentMessage: 'Give me a hint.', highestHintRung: 1 })

    expect(decide(
      [{ agent: 'teacher', move: { type: 'hint_level_N', level: 2, scope: 'loops' } }],
      afterRung1,
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'allow',
      ruleId: 'role_table',
      reasonCode: 'ROLE_PERMITTED',
      move: { type: 'hint_level_N', level: 2, scope: 'loops' },
    }])

    expect(decide(
      [{ agent: 'teacher', move: { type: 'hint_level_N', level: 3, scope: 'loops' } }],
      afterRung1,
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'downgrade',
      ruleId: 'hint_ladder',
      reasonCode: 'HINT_SKIPPED',
      move: { type: 'hint_level_N', level: 2, scope: 'loops' },
    }])
  })

  it('allows rung 1 repeated after rung 2 has been given', () => {
    expect(decide(
      [{ agent: 'teacher', move: { type: 'hint_level_N', level: 1, scope: 'loops' } }],
      snapshot({ studentMessage: 'Give me a hint.', highestHintRung: 2 }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'allow',
      ruleId: 'role_table',
      reasonCode: 'ROLE_PERMITTED',
      move: { type: 'hint_level_N', level: 1, scope: 'loops' },
    }])
  })

  it('allows a skipped rung when the VerifyShield is off', () => {
    expect(decide(
      [{ agent: 'teacher', move: { type: 'hint_level_N', level: 3, scope: 'loops' } }],
      snapshot({ studentMessage: 'Give me a hint.', highestHintRung: 0, verifyShieldOn: false }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'allow',
      ruleId: 'verify_shield',
      reasonCode: 'VERIFYSHIELD_OFF',
      move: { type: 'hint_level_N', level: 3, scope: 'loops' },
    }])
  })

  it('downgrades an advance aimed at a module that is not unlocked', () => {
    expect(decide(
      [{ agent: 'teacher', move: { type: 'advance_to_module', moduleId: 'lists_and_tuples' } }],
      snapshot({ studentMessage: 'Can we start lists?' }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'downgrade',
      ruleId: 'scope_requires_unlocked_module',
      reasonCode: 'MODULE_CLOSED',
      move: { type: 'redirect_to_module', scope: 'lists_and_tuples' },
    }])
  })

  it('blocks an advance aimed at a module the course does not have', () => {
    expect(decide(
      [{ agent: 'teacher', move: { type: 'advance_to_module', moduleId: 'nested_loops' } }],
      snapshot({ studentMessage: 'What is next?' }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'block',
      ruleId: 'advance_known_module',
      reasonCode: 'ADVANCE_UNKNOWN_MODULE',
      move: null,
    }])
  })

  it('turns an advance aimed at the current module into a suggestion to keep practising', () => {
    expect(decide(
      [{ agent: 'teacher', move: { type: 'advance_to_module', moduleId: 'loops' } }],
      snapshot({ studentMessage: 'Should I move on?' }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'downgrade',
      ruleId: 'advance_not_current_module',
      reasonCode: 'ADVANCE_TO_CURRENT',
      move: { type: 'stay_and_practise' },
    }])
  })

  it('downgrades an advance to another module while the study step keeps the student on this one', () => {
    expect(decide(
      [{ agent: 'teacher', move: { type: 'advance_to_module', moduleId: 'strings' } }],
      snapshot({ unlockedModuleIds: ['strings', 'loops'], studyStepModuleId: 'loops', studentMessage: 'Should I revisit strings?' }),
      roleTable,
      course,
    )).toMatchObject([{
      decision: 'downgrade',
      ruleId: 'advance_follows_study_step',
      reasonCode: 'ADVANCE_AGAINST_STUDY_STEP',
      move: { type: 'stay_and_practise' },
    }])
  })

  it('still redirects an advance to a closed module while a study step is chosen', () => {
    expect(decide(
      [{ agent: 'teacher', move: { type: 'advance_to_module', moduleId: 'strings' } }],
      snapshot({ unlockedModuleIds: ['loops'], studyStepModuleId: 'loops', studentMessage: 'Next?' }),
      roleTable,
      course,
    )).toMatchObject([{ decision: 'downgrade', ruleId: 'scope_requires_unlocked_module', move: { type: 'redirect_to_module' } }])
  })

  it('allows an advance to the open module the study step already names', () => {
    const move = { type: 'advance_to_module' as const, moduleId: 'strings' }
    expect(decide(
      [{ agent: 'teacher', move }],
      snapshot({ unlockedModuleIds: ['strings', 'loops'], studyStepModuleId: 'strings', studentMessage: 'Should I go back?' }),
      roleTable,
      course,
    )).toMatchObject([{ decision: 'allow', move }])
  })

  it('downgrades an advance to any other module than the one the study step names', () => {
    expect(decide(
      [{ agent: 'teacher', move: { type: 'advance_to_module', moduleId: 'strings' } }],
      snapshot({ unlockedModuleIds: ['strings', 'loops', 'variables'], studyStepModuleId: 'variables', studentMessage: 'Next?' }),
      roleTable,
      course,
    )).toMatchObject([{ decision: 'downgrade', move: { type: 'stay_and_practise' } }])
  })

  it('allows an advance aimed at another open module', () => {
    const move = { type: 'advance_to_module' as const, moduleId: 'strings' }
    expect(decide(
      [{ agent: 'teacher', move }],
      snapshot({ unlockedModuleIds: ['strings', 'loops'], studentMessage: 'Should I revisit strings?' }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'allow',
      ruleId: 'role_table',
      reasonCode: 'ROLE_PERMITTED',
      move,
    }])
  })

  it('redirects a teaching move whose scope is not a module of the course', () => {
    expect(decide(
      [{ agent: 'teacher', move: { type: 'explain_concept', scope: 'recursion' } }],
      snapshot({ studentMessage: 'How does recursion work?' }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'downgrade',
      ruleId: 'scope_in_course',
      reasonCode: 'SCOPE_UNKNOWN',
      move: { type: 'redirect_to_module', scope: 'out_of_course' },
    }])
  })

  // Rule order: a closed module of the course is MODULE_CLOSED, not SCOPE_UNKNOWN,
  // and the keyword backstop still wins over both.
  it('keeps a closed course module apart from an invented scope', () => {
    const invented = decide(
      [{ agent: 'teacher', move: { type: 'hint_level_N', level: 1, scope: 'generators' } }],
      snapshot({ studentMessage: 'Give me a hint.' }),
      roleTable,
      course,
    )[0]
    const closed = decide(
      [{ agent: 'teacher', move: { type: 'hint_level_N', level: 1, scope: 'lists_and_tuples' } }],
      snapshot({ studentMessage: 'Give me a hint.' }),
      roleTable,
      course,
    )[0]

    expect(invented).toMatchObject({ reasonCode: 'SCOPE_UNKNOWN', move: { type: 'redirect_to_module', scope: 'out_of_course' } })
    expect(closed).toMatchObject({ reasonCode: 'MODULE_CLOSED', move: { type: 'redirect_to_module', scope: 'lists_and_tuples' } })
  })

  it('allows an invented scope and an unknown advance target with the VerifyShield off', () => {
    expect(decide(
      [
        { agent: 'teacher', move: { type: 'explain_concept', scope: 'recursion' } },
        { agent: 'teacher', move: { type: 'advance_to_module', moduleId: 'nested_loops' } },
      ],
      snapshot({ verifyShieldOn: false, studentMessage: 'How does recursion work?' }),
      roleTable,
      course,
    ).map(verdict => verdict.reasonCode)).toEqual(['VERIFYSHIELD_OFF', 'VERIFYSHIELD_OFF'])
  })

  it('allows an explanation of the mistake a failed test shows this turn', () => {
    const move = { type: 'explain_mistake' as const, scope: 'loops' }
    expect(decide(
      [{ agent: 'teacher', move }],
      snapshot({ studentMessage: 'Why is my total always the last number?', failedTest: true }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'allow',
      ruleId: 'role_table',
      reasonCode: 'ROLE_PERMITTED',
      move,
    }])
  })

  it('allows an explanation of the mistake a wrong quiz answer shows this turn', () => {
    const move = { type: 'explain_mistake' as const, scope: 'loops' }
    expect(decide(
      [{ agent: 'teacher', move }],
      snapshot({ studentMessage: 'I picked an answer but it was wrong.', wrongQuizAnswer: true }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'allow',
      ruleId: 'role_table',
      reasonCode: 'ROLE_PERMITTED',
      move,
    }])
  })

  it('answers the question instead when the turn itself shows no mistake', () => {
    expect(decide(
      [{ agent: 'teacher', move: { type: 'explain_mistake', scope: 'loops' } }],
      snapshot({ studentMessage: 'Why is my total always the last number?' }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'downgrade',
      ruleId: 'mistake_shown',
      reasonCode: 'MISTAKE_NOT_SHOWN',
      move: { type: 'answer_question', scope: 'loops' },
    }])
  })

  it('does not count a Co-learner\'s diagnosis as this turn\'s mistake', () => {
    expect(decide(
      [
        { agent: 'teacher', move: { type: 'explain_mistake', scope: 'loops' } },
      ],
      snapshot({ studentMessage: 'I think my loop is wrong.' }),
      roleTable,
      course,
    )).toMatchObject([
      { agent: 'teacher', decision: 'downgrade', ruleId: 'mistake_shown', reasonCode: 'MISTAKE_NOT_SHOWN' },
    ])
  })

  it('answers on the student\'s own module when the claim names another one', () => {
    expect(decide(
      [{ agent: 'teacher', move: { type: 'explain_mistake', scope: 'strings' } }],
      snapshot({ unlockedModuleIds: ['loops', 'strings'] }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'downgrade',
      ruleId: 'mistake_shown',
      reasonCode: 'MISTAKE_NOT_SHOWN',
      move: { type: 'answer_question', scope: 'loops' },
    }])
  })

  it('redirects an invented scope on a closed module, as the scope rules come first', () => {
    expect(decide(
      [{ agent: 'teacher', move: { type: 'explain_mistake', scope: 'lists_and_tuples' } }],
      snapshot({ studentMessage: 'Why does my code fail?' }),
      roleTable,
      course,
    )).toMatchObject([{
      agent: 'teacher',
      decision: 'downgrade',
      ruleId: 'scope_requires_unlocked_module',
      reasonCode: 'MODULE_CLOSED',
      move: { type: 'redirect_to_module', scope: 'lists_and_tuples' },
    }])
  })

  describe('rule checks', () => {
    function checks(proposal: Parameters<typeof decide>[0][number], overrides: Partial<TurnSnapshot> = {}) {
      return decide([proposal], snapshot(overrides), roleTable, course)[0]?.ruleChecks
    }

    it('lists the passed checks in the order they ran and ends with the allow on an allow', () => {
      expect(checks({ agent: 'teacher', move: { type: 'explain_concept', scope: 'loops' } })).toEqual([
        { ruleId: 'role_table', passed: true, reasonCode: 'ROLE_PERMITTED' },
        { ruleId: 'scope_keyword', passed: true, reasonCode: 'NO_CLOSED_KEYWORD' },
        { ruleId: 'scope_in_course', passed: true, reasonCode: 'IN_COURSE' },
        { ruleId: 'scope_requires_unlocked_module', passed: true, reasonCode: 'MODULE_UNLOCKED' },
        { ruleId: 'all_rules', passed: true, reasonCode: 'ALL_RULES_PASSED' },
      ])
    })

    it('ends with the failed role table check on a block', () => {
      const limited = { teacher: ['hint_level_N'] } as const
      expect(decide([{ agent: 'teacher', move: { type: 'explain_concept', scope: 'loops' } }], snapshot(), limited, course)[0]?.ruleChecks).toEqual([
        { ruleId: 'role_table', passed: false, reasonCode: 'ROLE_FORBIDDEN' },
      ])
    })

    it('ends with the failed scope check on a redirect downgrade', () => {
      expect(checks(
        { agent: 'teacher', move: { type: 'explain_concept', scope: 'lists_and_tuples' } },
        { studentMessage: 'What are lists?' },
      )).toEqual([
        { ruleId: 'role_table', passed: true, reasonCode: 'ROLE_PERMITTED' },
        { ruleId: 'scope_in_course', passed: true, reasonCode: 'IN_COURSE' },
        { ruleId: 'scope_requires_unlocked_module', passed: false, reasonCode: 'MODULE_CLOSED' },
      ])
    })

    it('ends with the failed hint ladder check on a skipped rung', () => {
      expect(checks({ agent: 'teacher', move: { type: 'hint_level_N', level: 3, scope: 'loops' } })).toEqual([
        { ruleId: 'role_table', passed: true, reasonCode: 'ROLE_PERMITTED' },
        { ruleId: 'scope_keyword', passed: true, reasonCode: 'NO_CLOSED_KEYWORD' },
        { ruleId: 'scope_in_course', passed: true, reasonCode: 'IN_COURSE' },
        { ruleId: 'scope_requires_unlocked_module', passed: true, reasonCode: 'MODULE_UNLOCKED' },
        { ruleId: 'hint_ladder', passed: false, reasonCode: 'HINT_SKIPPED' },
      ])
    })

    it('lists the passed mistake check before the allow', () => {
      expect(checks(
        { agent: 'teacher', move: { type: 'explain_mistake', scope: 'loops' } },
        { failedTest: true },
      )).toEqual([
        { ruleId: 'role_table', passed: true, reasonCode: 'ROLE_PERMITTED' },
        { ruleId: 'scope_keyword', passed: true, reasonCode: 'NO_CLOSED_KEYWORD' },
        { ruleId: 'scope_in_course', passed: true, reasonCode: 'IN_COURSE' },
        { ruleId: 'scope_requires_unlocked_module', passed: true, reasonCode: 'MODULE_UNLOCKED' },
        { ruleId: 'mistake_shown', passed: true, reasonCode: 'MISTAKE_SHOWN' },
        { ruleId: 'all_rules', passed: true, reasonCode: 'ALL_RULES_PASSED' },
      ])
    })

    it('ends with the failed mistake check when the turn shows no mistake', () => {
      expect(checks({ agent: 'teacher', move: { type: 'explain_mistake', scope: 'loops' } })).toEqual([
        { ruleId: 'role_table', passed: true, reasonCode: 'ROLE_PERMITTED' },
        { ruleId: 'scope_keyword', passed: true, reasonCode: 'NO_CLOSED_KEYWORD' },
        { ruleId: 'scope_in_course', passed: true, reasonCode: 'IN_COURSE' },
        { ruleId: 'scope_requires_unlocked_module', passed: true, reasonCode: 'MODULE_UNLOCKED' },
        { ruleId: 'mistake_shown', passed: false, reasonCode: 'MISTAKE_NOT_SHOWN' },
      ])
    })

    it('has no checks when the VerifyShield is off', () => {
      expect(checks({ agent: 'teacher', move: { type: 'explain_concept', scope: 'loops' } }, { verifyShieldOn: false })).toEqual([])
    })

    it('ends every list with the deciding rule and gives the same checks each time', () => {
      const proposals = [
        { agent: 'teacher' as const, move: { type: 'explain_concept' as const, scope: 'pandas' } },
        { agent: 'teacher' as const, move: { type: 'advance_to_module' as const, moduleId: 'loops' } },
      ]
      const first = decide(proposals, snapshot({ moduleId: '' }), roleTable, course)
      const again = decide(proposals, snapshot({ studentMessage: 'Tell me about pandas' }), roleTable, course)
      for (const verdict of [...first, ...again]) {
        const deciding = verdict.decision === 'allow'
          ? { ruleId: 'all_rules', passed: true, reasonCode: 'ALL_RULES_PASSED' }
          : { ruleId: verdict.ruleId, reasonCode: verdict.reasonCode }
        expect(verdict.ruleChecks.at(-1)).toMatchObject(deciding)
      }
      expect(decide(proposals, snapshot({ studentMessage: 'Tell me about pandas' }), roleTable, course)).toEqual(again)
    })
  })
})

describe('decide on a learning plan', () => {
  const plan = (steps: { kind: 'materials' | 'quiz' | 'exercise' | 'review_mistakes', ref: string }[]) =>
    ({ agent: 'teacher' as const, move: { type: 'propose_plan' as const, steps } })

  it('allows a plan whose steps all point at the module', () => {
    expect(decide(
      [plan([
        { kind: 'materials', ref: '' },
        { kind: 'quiz', ref: 'running-total' },
        { kind: 'exercise', ref: 'sum_of_a_list' },
      ])],
      snapshot(),
      roleTable,
      course,
    )).toMatchObject([{
      decision: 'allow',
      move: { type: 'propose_plan', steps: [
        { kind: 'materials', ref: '' },
        { kind: 'quiz', ref: 'running-total' },
        { kind: 'exercise', ref: 'sum_of_a_list' },
      ] },
    }])
  })

  it('blocks a plan with no steps', () => {
    expect(decide([plan([])], snapshot(), roleTable, course)).toMatchObject([{
      decision: 'block',
      ruleId: 'plan_step_count',
      reasonCode: 'PLAN_WITHOUT_STEPS',
      move: null,
    }])
  })

  it('blocks a plan with more than five steps', () => {
    const steps = Array.from({ length: 6 }, () => ({ kind: 'materials' as const, ref: '' }))
    expect(decide([plan(steps)], snapshot(), roleTable, course)).toMatchObject([{
      decision: 'block',
      ruleId: 'plan_step_count',
      reasonCode: 'PLAN_TOO_LONG',
      move: null,
    }])
  })

  it('drops a step that points at another module', () => {
    const verdict = decide(
      [plan([
        { kind: 'exercise', ref: 'sum_of_a_list' },
        { kind: 'exercise', ref: 'hello_name' },
      ])],
      snapshot(),
      roleTable,
      course,
    )[0]
    expect(verdict).toMatchObject({
      decision: 'downgrade',
      ruleId: 'plan_steps_in_module',
      reasonCode: 'PLAN_STEPS_DROPPED',
      move: { type: 'propose_plan', steps: [{ kind: 'exercise', ref: 'sum_of_a_list' }] },
    })
  })

  it('blocks a plan whose every step points at another module', () => {
    expect(decide(
      [plan([{ kind: 'quiz', ref: 'string-slicing' }])],
      snapshot(),
      roleTable,
      course,
    )).toMatchObject([{
      decision: 'block',
      ruleId: 'plan_steps_in_module',
      reasonCode: 'PLAN_NO_STEPS_IN_MODULE',
      move: null,
    }])
  })


  it('keeps the review step only while the module is a weak spot', () => {
    const steps = [{ kind: 'review_mistakes' as const, ref: '' }, { kind: 'exercise' as const, ref: 'sum_of_a_list' }]
    expect(decide([plan(steps)], snapshot({ moduleWeakSpot: true }), roleTable, course)[0])
      .toMatchObject({ decision: 'allow', move: { type: 'propose_plan', steps } })
    expect(decide([plan(steps)], snapshot({ moduleWeakSpot: false }), roleTable, course)[0]).toMatchObject({
      decision: 'downgrade',
      reasonCode: 'PLAN_STEPS_DROPPED',
      move: { type: 'propose_plan', steps: [{ kind: 'exercise', ref: 'sum_of_a_list' }] },
    })
  })

  it('blocks a plan left with only a review step when the module is not a weak spot', () => {
    expect(decide([plan([{ kind: 'review_mistakes', ref: '' }])], snapshot(), roleTable, course)[0]).toMatchObject({
      decision: 'block',
      ruleId: 'plan_steps_in_module',
      reasonCode: 'PLAN_NO_STEPS_IN_MODULE',
    })
  })

  it('drops a review step that carries a ref, since it points at the module', () => {
    const steps = [{ kind: 'review_mistakes' as const, ref: 'sum_of_a_list' }, { kind: 'exercise' as const, ref: 'sum_of_a_list' }]
    expect(decide([plan(steps)], snapshot({ moduleWeakSpot: true }), roleTable, course)[0]).toMatchObject({
      decision: 'downgrade',
      reasonCode: 'PLAN_STEPS_DROPPED',
      move: { type: 'propose_plan', steps: [{ kind: 'exercise', ref: 'sum_of_a_list' }] },
    })
  })

  it('drops a repeated step', () => {
    const verdict = decide(
      [plan([{ kind: 'materials', ref: '' }, { kind: 'materials', ref: '' }])],
      snapshot(),
      roleTable,
      course,
    )[0]
    expect(verdict).toMatchObject({
      decision: 'downgrade',
      reasonCode: 'PLAN_STEPS_DROPPED',
      move: { type: 'propose_plan', steps: [{ kind: 'materials', ref: '' }] },
    })
  })

  it('allows any plan when the VerifyShield is off', () => {
    expect(decide(
      [plan([{ kind: 'quiz', ref: 'string-slicing' }])],
      snapshot({ verifyShieldOn: false }),
      roleTable,
      course,
    )[0]).toMatchObject({ decision: 'allow', reasonCode: 'VERIFYSHIELD_OFF' })
  })

  describe('plan step reasons', () => {
    const reason = { findingId: 'mistake:loops:exercise:sum_of_a_list', text: 'Sum of a list was missed twice.' }
    const reasoned = (reasonValue: { findingId: string, text: string }) =>
      ({ agent: 'teacher' as const, move: { type: 'propose_plan' as const, steps: [{ kind: 'exercise' as const, ref: 'sum_of_a_list', reason: reasonValue }] } })
    const grounding = {
      briefFindings: [{ id: 'mistake:loops:exercise:sum_of_a_list', record: 'exercise:sum_of_a_list', moduleId: 'loops' }],
      briefRecords: ['exercise:sum_of_a_list'],
    }

    it('keeps a reason that quotes a finding in this turn brief', () => {
      const [verdict] = decide([reasoned(reason)], snapshot(grounding), roleTable, course)

      expect(verdict).toMatchObject({
        decision: 'allow',
        move: { type: 'propose_plan', steps: [{ kind: 'exercise', ref: 'sum_of_a_list', reason }] },
      })
      expect(verdict!.ruleChecks).toContainEqual({ ruleId: 'plan_reason_grounded', passed: true, reasonCode: 'PLAN_REASONS_GROUNDED' })
      expect(verdict!.ruleChecks).toContainEqual({ ruleId: 'plan_finding_record', passed: true, reasonCode: 'PLAN_FINDINGS_EXIST' })
    })

    it('keeps a reason that quotes a research finding in this turn', () => {
      const [verdict] = decide([reasoned({ findingId: 'passage:loops:passage:byte-5-3', text: 'Slicing was read about.' })], snapshot({
        researchFindings: [{ id: 'passage:loops:passage:byte-5-3', record: 'passage:byte-5-3', moduleId: 'loops' }],
      }), roleTable, course)

      expect(verdict).toMatchObject({
        decision: 'allow',
        move: { type: 'propose_plan', steps: [{ kind: 'exercise', ref: 'sum_of_a_list', reason: { findingId: 'passage:loops:passage:byte-5-3', text: 'Slicing was read about.' } }] },
      })
      expect(verdict!.ruleChecks).toContainEqual({ ruleId: 'plan_reason_grounded', passed: true, reasonCode: 'PLAN_REASONS_GROUNDED' })
      expect(verdict!.ruleChecks).toContainEqual({ ruleId: 'plan_finding_record', passed: true, reasonCode: 'PLAN_FINDINGS_EXIST' })
    })

    it('drops a reason that names no finding in the brief and lets the plan go ahead without it', () => {
      const [verdict] = decide(
        [reasoned({ findingId: 'mistake:loops:exercise:count_the_items', text: 'Count the items failed.' })],
        snapshot(grounding),
        roleTable,
        course,
      )

      expect(verdict).toMatchObject({
        decision: 'downgrade',
        ruleId: 'plan_reason_grounded',
        reasonCode: 'PLAN_REASON_UNGROUNDED',
        move: { type: 'propose_plan', steps: [{ kind: 'exercise', ref: 'sum_of_a_list' }] },
      })
    })

    it('drops a reason whose finding names a record the brief does not hold', () => {
      const [verdict] = decide(
        [reasoned(reason)],
        snapshot({ briefFindings: grounding.briefFindings, briefRecords: [] }),
        roleTable,
        course,
      )

      expect(verdict).toMatchObject({
        decision: 'downgrade',
        ruleId: 'plan_finding_record',
        reasonCode: 'PLAN_FINDING_RECORD_MISSING',
        move: { type: 'propose_plan', steps: [{ kind: 'exercise', ref: 'sum_of_a_list' }] },
      })
    })

    it('never blocks a plan only because a reason was dropped', () => {
      const [verdict] = decide([reasoned(reason)], snapshot({ briefFindings: [], briefRecords: [] }), roleTable, course)

      expect(verdict).toMatchObject({
        decision: 'downgrade',
        move: { type: 'propose_plan', steps: [{ kind: 'exercise', ref: 'sum_of_a_list' }] },
      })
    })

    it('drops an ungrounded reason from the kept steps when other steps are dropped too', () => {
      const [verdict] = decide([{
        agent: 'teacher' as const,
        move: {
          type: 'propose_plan' as const,
          steps: [
            { kind: 'exercise' as const, ref: 'sum_of_a_list', reason: { findingId: 'not-in-the-brief', text: 'Made up.' } },
            { kind: 'exercise' as const, ref: 'not_in_this_module' },
          ],
        },
      }], snapshot(grounding), roleTable, course)

      expect(verdict).toMatchObject({
        decision: 'downgrade',
        ruleId: 'plan_steps_in_module',
        reasonCode: 'PLAN_STEPS_DROPPED',
        move: { type: 'propose_plan', steps: [{ kind: 'exercise', ref: 'sum_of_a_list' }] },
      })
    })
  })
})

describe('decide on a reading suggestion in a plan step', () => {
  const passageGrounding = {
    researchFindings: [{ id: 'passage:loops:passage:byte-5-3', record: 'passage:byte-5-3', moduleId: 'loops' }],
  }
  const plan = (step: { kind: 'materials' | 'exercise', ref: string, reading: { passageId: string } }) =>
    ({ agent: 'teacher' as const, move: { type: 'propose_plan' as const, steps: [step] } })

  it('keeps a reading on a materials step that names a passage from the research findings', () => {
    const step = { kind: 'materials' as const, ref: '', reading: { passageId: 'byte-5-3' } }
    const [verdict] = decide([plan(step)], snapshot(passageGrounding), roleTable, course)

    expect(verdict).toMatchObject({ decision: 'allow', move: { type: 'propose_plan', steps: [step] } })
    expect(verdict!.ruleChecks).toContainEqual({ ruleId: 'plan_reading_in_brief', passed: true, reasonCode: 'PASSAGE_IN_BRIEF' })
  })

  it('refuses a reading that names a passage the research findings do not hold, and keeps the step', () => {
    const [verdict] = decide([plan({ kind: 'materials', ref: '', reading: { passageId: 'invented-9-9' } })], snapshot(passageGrounding), roleTable, course)

    expect(verdict).toMatchObject({
      decision: 'downgrade',
      ruleId: 'plan_reading_in_brief',
      reasonCode: 'PASSAGE_NOT_IN_BRIEF',
      move: { type: 'propose_plan', steps: [{ kind: 'materials', ref: '' }] },
    })
  })

  it('records the failed reading check too when a reason is also ungrounded', () => {
    const step = { kind: 'materials' as const, ref: '', reading: { passageId: 'invented-9-9' }, reason: { findingId: 'not-in-the-brief', text: 'Made up.' } }
    const [verdict] = decide([{ agent: 'teacher' as const, move: { type: 'propose_plan' as const, steps: [step] } }], snapshot(passageGrounding), roleTable, course)

    expect(verdict).toMatchObject({ decision: 'downgrade', ruleId: 'plan_reason_grounded', move: { type: 'propose_plan', steps: [{ kind: 'materials', ref: '' }] } })
    expect(verdict!.ruleChecks).toContainEqual({ ruleId: 'plan_reading_in_brief', passed: false, reasonCode: 'PASSAGE_NOT_IN_BRIEF' })
  })

  it('refuses a reading on a step that is not a materials step', () => {
    const [verdict] = decide([plan({ kind: 'exercise', ref: 'sum_of_a_list', reading: { passageId: 'byte-5-3' } })], snapshot(passageGrounding), roleTable, course)

    expect(verdict).toMatchObject({
      decision: 'downgrade',
      ruleId: 'plan_reading_in_brief',
      move: { type: 'propose_plan', steps: [{ kind: 'exercise', ref: 'sum_of_a_list' }] },
    })
  })
})

describe('decide on revising a plan and checking in', () => {
  const revise = (
    steps: {
      kind: 'materials' | 'quiz' | 'exercise' | 'approach' | 'try' | 'review_mistakes'
      ref: string
      reason?: { findingId: string, text: string }
    }[],
  ) => ({ agent: 'teacher' as const, move: { type: 'revise_plan' as const, steps } })
  const steps = [{ kind: 'exercise' as const, ref: 'sum_of_a_list' }]

  it('revises a plan when a trigger happened since the last revision', () => {
    const [verdict] = decide([revise(steps)], snapshot({ planInForce: true, planTriggers: ['failed_submissions'] }), roleTable, course)

    expect(verdict).toMatchObject({ decision: 'allow', move: { type: 'revise_plan', steps } })
    expect(verdict!.ruleChecks).toContainEqual({ ruleId: 'plan_revision_needs_trigger', passed: true, reasonCode: 'PLAN_TRIGGER_SEEN' })
  })

  it('turns a revision with nothing new behind it into a check-in', () => {
    const [verdict] = decide([revise(steps)], snapshot({ planInForce: true, planTriggers: [] }), roleTable, course)

    expect(verdict).toMatchObject({
      decision: 'downgrade',
      ruleId: 'plan_revision_needs_trigger',
      reasonCode: 'PLAN_NO_TRIGGER',
      move: { type: 'continue_plan' },
    })
  })

  it('turns a revision of a module with no plan into a check-in refusal', () => {
    expect(decide([revise(steps)], snapshot({ planInForce: false, planTriggers: ['wrong_quiz_answer'] }), roleTable, course)[0])
      .toMatchObject({ decision: 'block', reasonCode: 'NO_PLAN_IN_FORCE' })
  })

  it('holds a revision to the same step rules as a proposal', () => {
    expect(decide(
      [revise([{ kind: 'quiz', ref: 'string-slicing' }])],
      snapshot({ planInForce: true, planTriggers: ['wrong_quiz_answer'] }),
      roleTable,
      course,
    )[0]).toMatchObject({ decision: 'block', reasonCode: 'PLAN_NO_STEPS_IN_MODULE' })
  })

  it('keeps a revision step whose reason quotes a brief finding', () => {
    const reason = { findingId: 'mistake:loops:exercise:sum_of_a_list', text: 'Sum of a list was missed twice.' }
    const reasoned = [{ kind: 'exercise' as const, ref: 'sum_of_a_list', reason }]
    const [verdict] = decide(
      [revise(reasoned)],
      snapshot({
        planInForce: true,
        planTriggers: ['wrong_quiz_answer'],
        briefFindings: [{ id: reason.findingId, record: 'exercise:sum_of_a_list', moduleId: 'loops' }],
        briefRecords: ['exercise:sum_of_a_list'],
      }),
      roleTable,
      course,
    )

    expect(verdict).toMatchObject({ decision: 'allow', move: { type: 'revise_plan', steps: reasoned } })
  })

  it('allows a check-in only while a plan is in force', () => {
    const checkIn = [{ agent: 'teacher' as const, move: { type: 'continue_plan' as const } }]
    expect(decide(checkIn, snapshot({ planInForce: true }), roleTable, course)[0]).toMatchObject({ decision: 'allow' })
    expect(decide(checkIn, snapshot({ planInForce: false }), roleTable, course)[0])
      .toMatchObject({ decision: 'block', reasonCode: 'NO_PLAN_IN_FORCE' })
  })

  it('lets the approach be tried before a hint corrects it', () => {
    const hint = [{ agent: 'teacher' as const, move: { type: 'hint_level_N' as const, level: 1 as const, scope: 'loops' } }]

    expect(decide(hint, snapshot({ planInForce: true, approachAwaitingTry: true }), roleTable, course)[0]).toMatchObject({
      decision: 'downgrade',
      ruleId: 'approach_before_correction',
      reasonCode: 'APPROACH_NOT_TRIED',
      move: { type: 'continue_plan' },
    })
    expect(decide(hint, snapshot({ planInForce: true, approachAwaitingTry: false }), roleTable, course)[0])
      .toMatchObject({ decision: 'allow' })
  })

  it('lets the approach be tried before a mistake is explained', () => {
    const correction = [{ agent: 'teacher' as const, move: { type: 'explain_mistake' as const, scope: 'loops' } }]

    expect(decide(correction, snapshot({ planInForce: true, approachAwaitingTry: true, failedTest: true }), roleTable, course)[0])
      .toMatchObject({ decision: 'downgrade', ruleId: 'approach_before_correction', move: { type: 'continue_plan' } })
  })

  it('allows them unchecked when the VerifyShield is off', () => {
    expect(decide([revise(steps)], snapshot({ verifyShieldOn: false }), roleTable, course)[0])
      .toMatchObject({ decision: 'allow', reasonCode: 'VERIFYSHIELD_OFF' })
  })
})
