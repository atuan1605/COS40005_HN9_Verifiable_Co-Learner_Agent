import { describe, expect, it } from 'vitest'
import { interviewState } from '../../server/interview'

const now = new Date('2026-12-26T10:00:00.000Z')

describe('the Interview lock, worked out when read', () => {
  it.each([
    ['a student never unlocked is locked', null, false, 'locked'],
    ['within the Start window the student is unlocked', '2026-12-26T10:15:00.000Z', false, 'unlocked'],
    ['the last instant of the window still counts', '2026-12-26T10:00:00.000Z', false, 'unlocked'],
    ['just after the window it is missed', '2026-12-26T09:59:59.999Z', false, 'missed'],
    ['an open Interview is in progress, whatever the window says', '2026-12-26T09:00:00.000Z', true, 'in_progress'],
    ['an open Interview with the unlock used up is in progress', null, true, 'in_progress'],
  ] as const)('%s', (_, startBy, open, state) => {
    expect(interviewState({ startBy, open }, now)).toBe(state)
  })
})
