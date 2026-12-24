import { describe, expect, it } from 'vitest'
import { pythonCourse } from '../../server/course'
import { estimateMastery, masteryParametersFor, traceMastery, type Observation } from '../../server/student-model'

const parameters = masteryParametersFor(pythonCourse.masteryThreshold)
const moduleIds = pythonCourse.modules.map(module => module.id)
type Timed = Observation & { time: string }
const sub = (exerciseId: string, allPassed: boolean, time: string): Timed =>
  ({ kind: 'submission', moduleId: 'getting_started', exerciseId, allPassed, time })
const quiz = (questionId: string, allPassed: boolean, time: string): Timed =>
  ({ kind: 'quiz_answer', moduleId: 'getting_started', questionId, allPassed, time })
const gettingStarted = (ledger: Timed[]) =>
  traceMastery(ledger, moduleIds, parameters).find(item => item.moduleId === 'getting_started')!

describe('BKT estimate trace', () => {
  it('reports each step in ledger order with before and after values', () => {
    const trace = gettingStarted([sub('say_hello', true, 't1'), quiz('print-text', false, 't2')])

    expect(trace.prior).toBe(0.1)
    expect(trace.steps.map(step => step.observation.time)).toEqual(['t1', 't2'])
    expect(trace.steps[0]!.before).toBe(0.1)
    expect(trace.steps[0]!.after).toBeCloseTo(0.433333, 6)
    expect(trace.steps[0]!.tag).toBe('raised')
    expect(trace.steps[1]!.before).toBe(trace.steps[0]!.after)
  })

  it('tags a mistake that leaves mastery where it was as held', () => {
    const passes = Array.from({ length: 6 }, (_, i) => quiz(`q${i}`, true, `a${i}`))
    const trace = gettingStarted([...passes, quiz('late', false, 'z')])
    const last = trace.steps.at(-1)!

    expect(last.tag).toBe('held')
    expect(last.reason).toBeNull()
    expect(last.after).toBe(last.before)
  })

  it('tags a wrong answer that the learning step lifts as raised, by the change in mastery', () => {
    // A large learning step outweighs what one wrong answer takes off the posterior.
    const learnsFast = { ...parameters, byKind: { ...parameters.byKind, quiz_answer: { ...parameters.byKind.quiz_answer, learning: 0.5 } } }
    const [step] = traceMastery([quiz('print-text', false, 't1')], moduleIds, learnsFast)
      .find(item => item.moduleId === 'getting_started')!.steps

    expect(step!.observation.allPassed).toBe(false)
    expect(step!.after).toBeGreaterThan(step!.before)
    expect(step!.tag).toBe('raised')
  })

  it('tags retries after a pass as did not count, with the reason', () => {
    const trace = gettingStarted([
      sub('say_hello', true, 't1'),
      sub('say_hello', true, 't2'),
      sub('say_hello', false, 't3'),
      quiz('print-text', false, 't4'),
      quiz('print-text', true, 't5'),
      quiz('print-text', false, 't6'),
    ])

    expect(trace.steps.map(step => step.reason)).toEqual([
      null,
      'exercise_already_passed',
      'exercise_already_passed',
      null,
      null,
      'question_already_answered_right',
    ])
    expect(trace.steps[1]!.tag).toBe('did_not_count')
    expect(trace.steps[5]!.tag).toBe('did_not_count')
    expect(trace.steps[4]!.tag).toBe('raised')
    expect(trace.steps[1]!.after).toBe(trace.steps[1]!.before)
  })

  it('marks the first-mastered step only once a passed exercise exists', () => {
    const quizzes = Array.from({ length: 8 }, (_, i) => quiz(`q${i}`, true, `a${i}`))
    const trace = gettingStarted([...quizzes, sub('say_hello', true, 'b'), quiz('q9', true, 'c')])

    expect(trace.steps[7]!.after).toBeGreaterThanOrEqual(parameters.threshold)
    expect(trace.steps.filter(step => step.firstMastered).map(step => step.observation.time)).toEqual(['b'])
  })

  it('ends on the same mastery as the existing estimate', () => {
    const ledger: Timed[] = [
      sub('say_hello', true, 't1'),
      quiz('print-text', false, 't2'),
      sub('say_hello', false, 't3'),
      quiz('comment-line', true, 't4'),
      { ...sub('x', true, 't5'), moduleId: 'not_in_course' },
    ]
    const estimated = estimateMastery(ledger, moduleIds, parameters)
    const traced = traceMastery(ledger, moduleIds, parameters)

    expect(traced.map(item => item.moduleId)).toEqual(moduleIds)
    traced.forEach((item, index) => {
      expect(item.steps.at(-1)?.after ?? item.prior).toBe(estimated[index]!.mastery)
    })
  })
})
