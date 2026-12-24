import { describe, expect, it } from 'vitest'
import { checkHeadline, practiceViewAfter, resultMark } from '../../app/workspace/practice-view'

describe('phone Practice views', () => {
  it('Run and Submit open the Result view from any view', () => {
    for (const view of ['problem', 'code', 'result'] as const) {
      expect(practiceViewAfter(view, 'run-started')).toBe('result')
      expect(practiceViewAfter(view, 'submit-started')).toBe('result')
    }
  })

  it('a new exercise opens on its Problem', () => {
    expect(practiceViewAfter('code', 'exercise-switched')).toBe('problem')
    expect(practiceViewAfter('result', 'exercise-switched')).toBe('problem')
  })
})

describe('Result tab mark', () => {
  it('is empty before anything ran', () => {
    expect(resultMark({})).toBe('none')
  })

  it('follows a Run', () => {
    expect(resultMark({ ranWithError: false })).toBe('passed')
    expect(resultMark({ ranWithError: true })).toBe('failed')
  })

  it('follows a check, which wins over a Run', () => {
    expect(resultMark({ ranWithError: true, testsPassed: [true, true, true] })).toBe('passed')
    expect(resultMark({ ranWithError: false, testsPassed: [true, false, true] })).toBe('failed')
  })
})

describe('practice check headline', () => {
  it('says all passed only when every test passed', () => {
    expect(checkHeadline([true, true, true])).toBe('All 3 tests passed')
    expect(checkHeadline([true, false, true])).toBe('2 of 3 tests passed')
    expect(checkHeadline([false, false, false])).toBe('0 of 3 tests passed')
    expect(checkHeadline([true])).toBe('All 1 test passed')
  })
})
