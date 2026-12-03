import { describe, expect, it } from 'vitest'
import { clockText, dayText } from '../app/admin/time'
import { rateText } from '../app/admin/rate'
import { filterDecisions } from '../app/admin/decisions'

// Every administrator page shows times in UTC, whatever the browser's zone.
describe('admin times', () => {
  it('gives the UTC day and clock of a moment near midnight', () => {
    expect(dayText('2026-03-01T23:30:05Z')).toBe('Mar 1, 2026')
    expect(clockText('2026-03-01T23:30:05Z')).toBe('23:30:05')
  })

  it('passes an unreadable time through as it is and gives no clock', () => {
    expect(dayText('not a time')).toBe('not a time')
    expect(clockText('not a time')).toBe('')
  })
})

describe('admin rates', () => {
  it('gives a share to one decimal place, and none when nothing ran', () => {
    expect(rateText(3, 140)).toBe('2.1%')
    expect(rateText(0, 12)).toBe('0%')
    expect(rateText(5, 5)).toBe('100%')
    expect(rateText(0, 0)).toBe('—')
  })
})

describe('decision filters', () => {
  const row = (agent: 'teacher' | 'co_learner', proposedMove: string, verifyShieldOn: boolean) =>
    ({ agent, proposedMove, verifyShieldOn })
  const rows = [
    row('teacher', 'hint', true),
    row('teacher', 'explain', false),
    row('co_learner', 'hint', true),
  ]

  it('keeps every decision when no filter is set', () => {
    expect(filterDecisions(rows, { agent: '', move: '', shield: '' })).toEqual(rows)
  })

  it('keeps only the decisions that match every filter set', () => {
    expect(filterDecisions(rows, { agent: 'teacher', move: 'hint', shield: '' })).toEqual([rows[0]])
    expect(filterDecisions(rows, { agent: '', move: '', shield: 'off' })).toEqual([rows[1]])
    expect(filterDecisions(rows, { agent: 'co_learner', move: '', shield: 'off' })).toEqual([])
  })
})
