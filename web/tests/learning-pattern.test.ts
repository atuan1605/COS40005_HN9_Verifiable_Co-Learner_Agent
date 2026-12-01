import { describe, expect, it } from 'vitest'
import { learningPattern } from '../server/learning-pattern'

// Records in, pattern out. The same records always give the same pattern, in
// whatever order the stores hand them over.

function records(overrides: Partial<Parameters<typeof learningPattern>[0]> = {}) {
  return {
    evidence: [],
    exercises: [],
    submissions: [],
    quizAnswers: [],
    activity: [],
    decisions: [],
    ...overrides,
  }
}

const courses = [
  { moduleId: 'getting_started', exerciseId: 'say_hello' },
  { moduleId: 'getting_started', exerciseId: 'store_the_name' },
  { moduleId: 'loops', exerciseId: 'sum_of_a_list' },
]

function failedSubmission(time: string, moduleId: string, exerciseId: string, findings: string[] = []) {
  return { time, moduleId, exerciseId, outcome: 'failed' as const, findings }
}

function run(time: string, exerciseId: string, outcome: string) {
  return {
    time,
    type: 'run_finished',
    moduleId: null,
    payload: { exerciseId, outcome, errorType: outcome === 'error' ? 'NameError' : null },
  }
}

function quizRow(time: string, moduleId: string, questionId: string, correct: boolean, misconceptionId: string | null = null) {
  return { time, moduleId, questionId, correct, misconceptionId }
}

function quizAnswered(time: string, moduleId: string, questionId: string, correct: boolean, repeat = false) {
  return { time, type: 'quiz_answered', moduleId: null, payload: { moduleId, questionId, correct, ...(repeat ? { repeat: true } : {}) } }
}

describe('the learning pattern', () => {
  it('is empty for a student with no records', () => {
    expect(learningPattern(records())).toEqual({
      weakSpots: [],
      misconceptionSightings: [],
      recurringErrors: [],
      exerciseAttempts: [],
      hintRungs: [],
      materialsSeconds: [],
    })
  })

  it('counts a misconception sighting once per submission that shows it, and notes when last seen', () => {
    const pattern = learningPattern(records({
      submissions: [
        { time: '2026-11-19T08:00:00Z', moduleId: 'getting_started', exerciseId: 'say_hello', outcome: 'failed', findings: ['missing_quotes'] },
        { time: '2026-11-19T09:00:00Z', moduleId: 'getting_started', exerciseId: 'say_hello', outcome: 'passed', findings: ['missing_quotes'] },
        { time: '2026-11-19T10:00:00Z', moduleId: 'getting_started', exerciseId: 'sign_the_program', outcome: 'failed', findings: [] },
      ],
    }))
    expect(pattern.misconceptionSightings).toEqual([
      { misconceptionId: 'missing_quotes', count: 2, lastSeen: '2026-11-19T09:00:00Z' },
    ])
  })

  it('counts a wrong quiz answer naming a misconception as one more sighting', () => {
    const pattern = learningPattern(records({
      submissions: [
        { time: '2026-11-19T08:00:00Z', moduleId: 'getting_started', exerciseId: 'say_hello', outcome: 'failed', findings: ['missing_quotes'] },
      ],
      quizAnswers: [
        quizRow('2026-11-19T11:00:00Z', 'getting_started', 'print-text', false, 'missing_quotes'),
        quizRow('2026-11-19T07:00:00Z', 'getting_started', 'print-text', false, 'missing_quotes'),
      ],
    }))
    expect(pattern.misconceptionSightings).toEqual([
      { misconceptionId: 'missing_quotes', count: 3, lastSeen: '2026-11-19T11:00:00Z' },
    ])
  })

  it('orders misconception sightings by how often, then by id', () => {
    const pattern = learningPattern(records({
      submissions: [
        { time: '2026-11-19T08:00:00Z', moduleId: 'loops', exerciseId: 'sum_of_a_list', outcome: 'failed', findings: ['sum_instead_of_loop'] },
        { time: '2026-11-19T09:00:00Z', moduleId: 'loops', exerciseId: 'sum_of_a_list', outcome: 'failed', findings: ['accumulator_reset_inside_loop'] },
        { time: '2026-11-19T10:00:00Z', moduleId: 'loops', exerciseId: 'count_items', outcome: 'failed', findings: ['accumulator_reset_inside_loop'] },
      ],
    }))
    expect(pattern.misconceptionSightings.map(spot => spot.misconceptionId)).toEqual([
      'accumulator_reset_inside_loop',
      'sum_instead_of_loop',
    ])
  })

  it('counts every failed run, failed submission and wrong quiz answer once for its module', () => {
    const pattern = learningPattern(records({
      exercises: courses,
      submissions: [failedSubmission('2026-11-19T08:00:00Z', 'getting_started', 'say_hello')],
      quizAnswers: [quizRow('2026-11-19T09:00:00Z', 'getting_started', 'print-text', false)],
      activity: [run('2026-11-19T10:00:00Z', 'say_hello', 'error')],
    }))

    expect(pattern.weakSpots).toEqual([{
      moduleId: 'getting_started',
      count: 3,
      targets: [
        { kind: 'exercise', id: 'say_hello' },
        { kind: 'question', id: 'print-text' },
      ],
      lastSeen: '2026-11-19T10:00:00Z',
    }])
  })

  it('counts several failed tests or findings in one submission as one mistake', () => {
    const pattern = learningPattern(records({
      exercises: courses,
      submissions: [failedSubmission('2026-11-19T08:00:00Z', 'getting_started', 'say_hello', ['unquoted_text', 'text_plus_number'])],
      activity: [run('2026-11-19T09:00:00Z', 'say_hello', 'stopped')],
    }))

    expect(pattern.weakSpots).toEqual([{
      moduleId: 'getting_started',
      count: 2,
      targets: [{ kind: 'exercise', id: 'say_hello' }],
      lastSeen: '2026-11-19T09:00:00Z',
    }])
  })

  it('never counts a refused submission as a mistake', () => {
    const pattern = learningPattern(records({
      exercises: courses,
      submissions: [
        { time: '2026-11-19T08:00:00Z', moduleId: 'getting_started', exerciseId: 'say_hello', outcome: 'refused', findings: [] },
        failedSubmission('2026-11-19T09:00:00Z', 'getting_started', 'store_the_name'),
      ],
    }))

    expect(pattern.weakSpots).toEqual([])
  })

  it('makes a module a weak spot only at two unresolved mistakes', () => {
    const one = learningPattern(records({
      exercises: courses,
      submissions: [failedSubmission('2026-11-19T08:00:00Z', 'getting_started', 'say_hello')],
    }))
    const two = learningPattern(records({
      exercises: courses,
      submissions: [
        failedSubmission('2026-11-19T08:00:00Z', 'getting_started', 'say_hello'),
        failedSubmission('2026-11-19T09:00:00Z', 'getting_started', 'say_hello'),
      ],
    }))

    expect(one.weakSpots).toEqual([])
    expect(two.weakSpots).toEqual([{
      moduleId: 'getting_started',
      count: 2,
      targets: [{ kind: 'exercise', id: 'say_hello' }],
      lastSeen: '2026-11-19T09:00:00Z',
    }])
  })

  it('counts each recorded run and submission once even when a read returns duplicate rows', () => {
    const submission = { ...failedSubmission('2026-11-19T08:00:00Z', 'getting_started', 'say_hello'), id: 'submission-1' }
    const first = { ...run('2026-11-19T09:00:00Z', 'say_hello', 'error'), id: 1 }
    const pattern = learningPattern(records({ exercises: courses,
      submissions: [submission, submission], activity: [first, first] }))
    expect(pattern.weakSpots[0]).toMatchObject({ moduleId: 'getting_started', count: 2 })
  })

  it('resolves a failed run and every failed submission on the exercise a later pass clears', () => {
    const pattern = learningPattern(records({
      exercises: courses,
      activity: [run('2026-11-19T08:00:00Z', 'say_hello', 'stopped')],
      submissions: [
        failedSubmission('2026-11-19T09:00:00Z', 'getting_started', 'say_hello'),
        failedSubmission('2026-11-19T10:00:00Z', 'getting_started', 'say_hello'),
        { time: '2026-11-19T11:00:00Z', moduleId: 'getting_started', exerciseId: 'say_hello', outcome: 'passed', findings: [] },
        // One failure after the pass is a new unresolved mistake.
        failedSubmission('2026-11-19T12:00:00Z', 'getting_started', 'say_hello'),
      ],
    }))

    expect(pattern.weakSpots).toEqual([])
  })

  it('keeps the mistakes of another exercise and another question unresolved', () => {
    const pattern = learningPattern(records({
      exercises: courses,
      submissions: [
        failedSubmission('2026-11-19T08:00:00Z', 'getting_started', 'say_hello'),
        { time: '2026-11-19T09:00:00Z', moduleId: 'getting_started', exerciseId: 'say_hello', outcome: 'passed', findings: [] },
        failedSubmission('2026-11-19T10:00:00Z', 'getting_started', 'store_the_name'),
      ],
      quizAnswers: [quizRow('2026-11-19T11:00:00Z', 'getting_started', 'print-text', false)],
    }))

    expect(pattern.weakSpots).toEqual([{
      moduleId: 'getting_started',
      count: 2,
      targets: [
        { kind: 'exercise', id: 'store_the_name' },
        { kind: 'question', id: 'print-text' },
      ],
      lastSeen: '2026-11-19T11:00:00Z',
    }])
  })

  it('resolves a wrong quiz answer when a later answer to the same question is right', () => {
    const wrongFirst = quizRow('2026-11-19T08:00:00Z', 'getting_started', 'print-text', false)
    const otherWrong = quizRow('2026-11-19T08:30:00Z', 'getting_started', 'store-name', false)
    const pattern = learningPattern(records({
      exercises: courses,
      quizAnswers: [wrongFirst, otherWrong],
      activity: [
        quizAnswered('2026-11-19T08:01:00Z', 'getting_started', 'print-text', false),
        // A repeat of the same wrong answer adds nothing; the right repeat clears
        // the question.
        quizAnswered('2026-11-19T09:00:00Z', 'getting_started', 'print-text', false, true),
        quizAnswered('2026-11-19T10:00:00Z', 'getting_started', 'print-text', true, true),
      ],
    }))

    expect(pattern.weakSpots).toEqual([])
  })

  it('counts a stored wrong answer once, not beside the event that records it', () => {
    const pattern = learningPattern(records({
      exercises: courses,
      quizAnswers: [quizRow('2026-11-19T08:00:00Z', 'getting_started', 'print-text', false)],
      activity: [quizAnswered('2026-11-19T08:00:01Z', 'getting_started', 'print-text', false)],
    }))

    expect(pattern.weakSpots).toEqual([])
  })

  it('counts a wrong repeat after a right answer as a new mistake', () => {
    const pattern = learningPattern(records({
      exercises: courses,
      quizAnswers: [quizRow('2026-11-19T08:00:00Z', 'getting_started', 'print-text', true)],
      activity: [
        quizAnswered('2026-11-19T09:00:00Z', 'getting_started', 'print-text', false, true),
        quizAnswered('2026-11-19T10:00:00Z', 'getting_started', 'print-text', false, true),
      ],
    }))

    expect(pattern.weakSpots).toEqual([{
      moduleId: 'getting_started',
      count: 2,
      targets: [{ kind: 'question', id: 'print-text' }],
      lastSeen: '2026-11-19T10:00:00Z',
    }])
  })

  it('leaves a passing run unable to resolve a failed one', () => {
    const pattern = learningPattern(records({
      exercises: courses,
      activity: [
        run('2026-11-19T08:00:00Z', 'say_hello', 'failed'),
        run('2026-11-19T09:00:00Z', 'say_hello', 'completed'),
        run('2026-11-19T10:00:00Z', 'say_hello', 'error'),
      ],
    }))

    expect(pattern.weakSpots).toEqual([{
      moduleId: 'getting_started',
      count: 2,
      targets: [{ kind: 'exercise', id: 'say_hello' }],
      lastSeen: '2026-11-19T10:00:00Z',
    }])
  })

  it('ignores a run whose exercise the course does not hold', () => {
    const pattern = learningPattern(records({
      exercises: courses,
      activity: [
        run('2026-11-19T08:00:00Z', 'not_an_exercise', 'error'),
        run('2026-11-19T09:00:00Z', 'say_hello', 'error'),
      ],
    }))

    expect(pattern.weakSpots).toEqual([])
  })

  it('does not depend on the error kind or on time passing', () => {
    const pattern = learningPattern(records({
      exercises: courses,
      activity: [
        run('2026-01-01T08:00:00Z', 'say_hello', 'error'),
        run('2026-11-19T08:00:00Z', 'say_hello', 'stopped'),
        run('2026-11-19T08:01:00Z', 'say_hello', 'failed'),
      ],
    }))

    expect(pattern.weakSpots).toEqual([{
      moduleId: 'getting_started',
      count: 3,
      targets: [{ kind: 'exercise', id: 'say_hello' }],
      lastSeen: '2026-11-19T08:01:00Z',
    }])
  })

  it('tallies the error kinds runs and failed submissions name', () => {
    const pattern = learningPattern(records({
      submissions: [
        { time: '2026-11-19T08:00:00Z', moduleId: 'getting_started', exerciseId: 'say_hello', outcome: 'failed', findings: [] },
        { time: '2026-11-19T09:00:00Z', moduleId: 'getting_started', exerciseId: 'say_hello', outcome: 'failed', findings: [] },
        { time: '2026-11-19T10:00:00Z', moduleId: 'getting_started', exerciseId: 'say_hello', outcome: 'refused', findings: [] },
      ],
      activity: [
        { time: '2026-11-19T08:30:00Z', type: 'run_finished', moduleId: 'getting_started', payload: { outcome: 'error', errorType: 'NameError' } },
        { time: '2026-11-19T08:31:00Z', type: 'run_finished', moduleId: 'getting_started', payload: { outcome: 'error', errorType: 'NameError' } },
        { time: '2026-11-19T08:32:00Z', type: 'run_finished', moduleId: 'getting_started', payload: { outcome: 'stopped' } },
        { time: '2026-11-19T08:33:00Z', type: 'run_finished', moduleId: 'getting_started', payload: { outcome: 'completed' } },
      ],
    }))
    expect(pattern.recurringErrors).toEqual([
      { kind: 'NameError', count: 2 },
      { kind: 'failed', count: 2 },
      { kind: 'stopped', count: 1 },
    ])
  })

  it('reports the attempts an exercise took to pass, and whether it passed', () => {
    const pattern = learningPattern(records({
      evidence: [
        { time: '2026-11-19T08:00:00Z', moduleId: 'getting_started', exerciseId: 'say_hello', allPassed: false },
        { time: '2026-11-19T09:00:00Z', moduleId: 'getting_started', exerciseId: 'say_hello', allPassed: false },
        { time: '2026-11-19T10:00:00Z', moduleId: 'getting_started', exerciseId: 'say_hello', allPassed: true },
        // A pass after the first pass does not add to the attempts to pass.
        { time: '2026-11-19T11:00:00Z', moduleId: 'getting_started', exerciseId: 'say_hello', allPassed: true },
        { time: '2026-11-19T08:00:00Z', moduleId: 'loops', exerciseId: 'sum_of_a_list', allPassed: false },
      ],
    }))
    expect(pattern.exerciseAttempts).toEqual([
      { exerciseId: 'say_hello', attempts: 3, passed: true },
      { exerciseId: 'sum_of_a_list', attempts: 1, passed: false },
    ])
  })

  it('lists the hint rungs a module has used, from the decisions', () => {
    const pattern = learningPattern(records({
      decisions: [
        { moduleId: 'loops', ruledMove: 'hint_level_1' },
        { moduleId: 'loops', ruledMove: 'hint_level_2' },
        { moduleId: 'loops', ruledMove: 'hint_level_1' },
        { moduleId: 'loops', ruledMove: 'answer_question' },
        { moduleId: 'strings', ruledMove: 'hint_level_1' },
        { moduleId: null, ruledMove: 'hint_level_3' },
      ],
    }))
    expect(pattern.hintRungs).toEqual([
      { moduleId: 'loops', rungs: [1, 2] },
      { moduleId: 'strings', rungs: [1] },
    ])
  })

  it('adds up the time on materials from module_opened and mode_switched', () => {
    const pattern = learningPattern(records({
      activity: [
        { time: '2026-11-19T08:00:00Z', type: 'module_opened', moduleId: 'getting_started', payload: {} },
        // 10 minutes on materials, then away to practice.
        { time: '2026-11-19T08:10:00Z', type: 'mode_switched', moduleId: null, payload: { mode: 'practice' } },
        { time: '2026-11-19T08:15:00Z', type: 'mode_switched', moduleId: null, payload: { mode: 'materials' } },
        // Back to materials for five minutes, until another module opens.
        { time: '2026-11-19T08:20:00Z', type: 'module_opened', moduleId: 'variables', payload: {} },
        // Ten minutes back on materials, until another module opens.
        { time: '2026-11-19T08:25:00Z', type: 'module_opened', moduleId: 'getting_started', payload: {} },
        // The trailing materials stretch ends at the last event, ten minutes on.
        { time: '2026-11-19T08:35:00Z', type: 'mode_switched', moduleId: null, payload: { mode: 'practice' } },
      ],
    }))
    expect(pattern.materialsSeconds).toEqual([
      { moduleId: 'getting_started', seconds: 1500 },
      { moduleId: 'variables', seconds: 300 },
    ])
  })

  it('gives the same pattern for the same records in a different order', () => {
    const submissions = [
      failedSubmission('2026-11-19T08:00:00Z', 'getting_started', 'say_hello', ['missing_quotes']),
      { time: '2026-11-19T09:00:00Z', moduleId: 'getting_started', exerciseId: 'say_hello', outcome: 'passed' as const, findings: [] },
      failedSubmission('2026-11-19T10:00:00Z', 'getting_started', 'store_the_name'),
    ]
    const activity = [
      run('2026-11-19T07:00:00Z', 'say_hello', 'error'),
      quizAnswered('2026-11-19T11:00:00Z', 'getting_started', 'print-text', false),
      { time: '2026-11-19T12:00:00Z', type: 'module_opened', moduleId: 'getting_started', payload: {} },
      { time: '2026-11-19T12:10:00Z', type: 'mode_switched', moduleId: null, payload: { mode: 'practice' } },
    ]
    const quizAnswers = [quizRow('2026-11-19T11:00:00Z', 'getting_started', 'print-text', false)]
    const decisions = [
      { moduleId: 'getting_started', ruledMove: 'hint_level_1' },
      { moduleId: 'getting_started', ruledMove: 'answer_question' },
    ]
    const first = learningPattern(records({ exercises: courses, submissions, quizAnswers, activity, decisions }))
    const second = learningPattern(records({
      exercises: courses,
      submissions: [...submissions].reverse(),
      quizAnswers: [...quizAnswers].reverse(),
      activity: [...activity].reverse(),
      decisions: [...decisions].reverse(),
    }))
    expect(second).toEqual(first)
  })

  it('gives the same pattern when it is read again', () => {
    const data = records({
      exercises: courses,
      submissions: [failedSubmission('2026-11-19T08:00:00Z', 'getting_started', 'say_hello')],
      activity: [run('2026-11-19T09:00:00Z', 'say_hello', 'error')],
    })

    expect(learningPattern(data)).toEqual(learningPattern(data))
  })
})
