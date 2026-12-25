import { describe, expect, it } from 'vitest'
import { checkCorrectnessClaim, type CheckedWork } from '../../server/verify-shield/check-correctness-claim'

const passes = (reply: string, checked: Partial<CheckedWork> = {}) =>
  checkCorrectnessClaim(reply, { submission: 'none', mistakeThisTurn: false, ...checked }).passed

const claims = [
  'Your code is correct, well done!',
  'Nice. **Your solution is perfect.**',
  'Your function works perfectly.',
  'This program works.',
  'You\'ve solved the exercise!',
  'You have completed this exercise.',
  'All the tests pass.',
  'Great, your code looks correct.',
]

describe('checkCorrectnessClaim', () => {
  it.each(claims)('refuses %j until a submission has passed', (reply) => {
    expect(passes(reply)).toBe(false)
    expect(passes(reply, { submission: 'failed', mistakeThisTurn: true })).toBe(false)
    expect(passes(reply, { submission: 'passed' })).toBe(true)
  })

  it.each([
    'Your code is not correct yet.',
    'Your code isn\'t correct.',
    'Is your code correct? Submit it to find out.',
    'Submit it to check whether your code is correct.',
    'Once your code works, submit it.',
    'If your function is correct, it returns 6.',
    'Your loop header is right. Look at the line under it.',
    'Your code works for positive numbers. Try a negative one.',
    'Your code is correct up to line 3.',
    'Your code is right there in the editor.',
    'Yes, that is right: a loop repeats its body.',
    'Good question! You are on the right track.',
    'The function returns the correct total when every number is added.',
    'The test checks `your code is correct`.',
  ])('lets %j through', (reply) => {
    expect(passes(reply)).toBe(true)
    expect(passes(reply, { submission: 'failed' })).toBe(true)
  })

  it.each(['Correct! Now look at the loop.', 'Well done!', 'Your answer is right.'])('refuses %j only on a turn that carries a mistake', (reply) => {
    expect(passes(reply)).toBe(true)
    expect(passes(reply, { mistakeThisTurn: true })).toBe(false)
  })

  it('refuses praise for the code after a wrong Quiz answer, even with a passed submission', () => {
    expect(passes('Your answer is correct.', { submission: 'passed', mistakeThisTurn: true })).toBe(false)
  })
})
