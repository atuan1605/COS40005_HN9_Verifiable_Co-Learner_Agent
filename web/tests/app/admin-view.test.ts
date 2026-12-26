import { describe, expect, it } from 'vitest'
import { clockText, dayText } from '../../app/admin/time'
import { rateText } from '../../app/admin/rate'
import { averageMasteryText, chainBreakDetail, chainBreakTitle, copyIdLabel, filterDecisions, masterySentence, studentNumberText, unlockedText } from '../../app/admin/decisions'
import { explainChainBreak } from '../../server/storage/decision-log'
import { shieldBanner } from '../../app/admin/verify-shield'
import { closeMenuPastPhone, phoneMenuQuery, trappedFocus } from '../../app/admin/menu-focus'
import { messageFrom, refusedRead } from '../../app/admin/message'
import { deleteConfirmed } from '../../app/admin/delete-confirm'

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

describe('decision student', () => {
  it('names the student by Student number, or as deleted once they are gone', () => {
    expect(studentNumberText({ studentNumber: 'SWB0001' })).toBe('SWB0001')
    expect(studentNumberText({ studentNumber: null })).toBe('Deleted student')
  })

  it('names nothing for a decision read without its Student number', () => {
    expect(studentNumberText({})).toBeNull()
  })

  it('says whose student ID a worded Copy ID button copies', () => {
    expect(copyIdLabel({ studentNumber: 'SWB0001' })).toBe('student ID of SWB0001')
    expect(copyIdLabel({ studentNumber: null })).toBe('student ID of a deleted student')
    expect(copyIdLabel({})).toBe('student ID')
  })
})

describe('decision mastery', () => {
  const decision = {
    masteries: [
      { moduleId: 'm1', mastery: 0.9 },
      { moduleId: 'm2', mastery: 0.4 },
      { moduleId: 'm3', mastery: 0.2 },
    ],
    unlockedModuleIds: ['m1', 'm2'],
  }

  it('averages the mastery to two places, or a dash when there is none', () => {
    expect(averageMasteryText(decision)).toBe('0.50')
    expect(averageMasteryText({ masteries: [], unlockedModuleIds: [] })).toBe('—')
  })

  it('says in words what the mastery strip shows, for a screen reader', () => {
    expect(masterySentence(decision)).toBe('2 of 3 modules unlocked, average mastery 0.50.')
    expect(masterySentence({ masteries: [{ moduleId: 'm1', mastery: 0.3 }], unlockedModuleIds: ['m1'] }))
      .toBe('1 of 1 module unlocked, average mastery 0.30.')
    expect(masterySentence({ masteries: [], unlockedModuleIds: [] })).toBe('No module mastery recorded.')
    // The Interviewer records the modules it knew to be open, and reads no mastery.
    expect(masterySentence({ masteries: [], unlockedModuleIds: ['m1', 'm2'] })).toBe('2 modules unlocked, mastery not read.')
    expect(unlockedText({ masteries: [], unlockedModuleIds: ['m1', 'm2'] })).toBe('2')
    expect(unlockedText(decision)).toBe('2/3')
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

describe('chain breaks', () => {
  it('calls a row edited when its link to the decision before it still holds', () => {
    expect(explainChainBreak(1167, 'abc', { id: 1166, contentHash: 'abc' }))
      .toEqual({ reason: 'edited', previousId: 1166 })
  })

  it('calls a row unlinked when the decision before it no longer has the hash it points to', () => {
    expect(explainChainBreak(1167, 'abc', { id: 1165, contentHash: 'xyz' }))
      .toEqual({ reason: 'unlinked', previousId: 1165 })
  })

  it('treats the first decision as linked only to the genesis hash', () => {
    expect(explainChainBreak(1, 'genesis', null)).toEqual({ reason: 'edited', previousId: null })
    expect(explainChainBreak(5, 'abc', null)).toEqual({ reason: 'unlinked', previousId: null })
  })
})

describe('chain break text', () => {
  it('names the missing decisions when ids are skipped before an unlinked row', () => {
    expect(chainBreakTitle({ firstBrokenId: 1167, reason: 'unlinked', previousId: 1165 }))
      .toBe('Decision #1166 was deleted')
    expect(chainBreakTitle({ firstBrokenId: 1170, reason: 'unlinked', previousId: 1165 }))
      .toBe('Decisions #1166–#1169 were deleted')
  })

  it('says an unlinked row with no gap had the decision before it rewritten', () => {
    expect(chainBreakTitle({ firstBrokenId: 1167, reason: 'unlinked', previousId: 1166 }))
      .toBe('Decision #1166 was rewritten')
  })

  it('says every decision before the first one left was deleted', () => {
    expect(chainBreakTitle({ firstBrokenId: 5, reason: 'unlinked', previousId: null }))
      .toBe('Decisions before #5 were deleted')
  })

  it('names an edited row as edited', () => {
    expect(chainBreakTitle({ firstBrokenId: 1167, reason: 'edited', previousId: 1166 }))
      .toBe('Decision #1167 was edited')
  })
})

describe('chain break detail', () => {
  it('says in one line which link failed and that later decisions are unverified', () => {
    expect(chainBreakDetail({ firstBrokenId: 1167, reason: 'edited', previousId: 1166 }))
      .toBe('Its content no longer matches its hash. Decisions from #1167 on are unverified.')
    expect(chainBreakDetail({ firstBrokenId: 1167, reason: 'unlinked', previousId: 1165 }))
      .toBe('#1167 no longer links back to #1165. Decisions from #1167 on are unverified.')
    expect(chainBreakDetail({ firstBrokenId: 5, reason: 'unlinked', previousId: null }))
      .toBe('#5 is now the first decision but does not start the chain. Decisions from #5 on are unverified.')
  })
})

// The banner in the administrator frame speaks only when the VerifyShield is off or unread.
describe('the VerifyShield banner', () => {
  it('says nothing while the VerifyShield is on', () => {
    expect(shieldBanner({ on: true, failed: false, refused: false })).toBeNull()
  })

  it('warns while the VerifyShield is off', () => {
    expect(shieldBanner({ on: false, failed: false, refused: false })).toBe('off')
  })

  it('says the state is unknown when the setting could not be read, rather than guess', () => {
    expect(shieldBanner({ on: undefined, failed: true, refused: false })).toBe('unknown')
    expect(shieldBanner({ on: false, failed: true, refused: false })).toBe('unknown')
  })

  it('says nothing before the first read arrives', () => {
    expect(shieldBanner({ on: undefined, failed: false, refused: false })).toBeNull()
  })

  it('leaves a refused reader to the page, which already says so', () => {
    expect(shieldBanner({ on: undefined, failed: true, refused: true })).toBeNull()
  })
})

// The phone menu keeps Tab and Shift+Tab inside itself while it is open.
describe('the phone menu focus trap', () => {
  it('sends Tab from the last control back to the first', () => {
    expect(trappedFocus({ count: 8, current: 7, backwards: false })).toBe(0)
  })

  it('sends Shift+Tab from the first control to the last', () => {
    expect(trappedFocus({ count: 8, current: 0, backwards: true })).toBe(7)
  })

  it('leaves Tab between inner controls to the browser', () => {
    expect(trappedFocus({ count: 8, current: 3, backwards: false })).toBeNull()
    expect(trappedFocus({ count: 8, current: 3, backwards: true })).toBeNull()
  })

  it('pulls focus that has left the menu back inside it', () => {
    expect(trappedFocus({ count: 8, current: -1, backwards: false })).toBe(0)
    expect(trappedFocus({ count: 8, current: -1, backwards: true })).toBe(7)
  })

  it('has nowhere to send focus in an empty menu', () => {
    expect(trappedFocus({ count: 0, current: -1, backwards: false })).toBeNull()
  })
})

// The phone menu is hidden from lg up, so a menu left open while the window widens would keep the
// page inert and unscrollable. It closes as the width crosses lg.
describe('the phone menu at desktop width', () => {
  function fakeMedia() {
    const listeners = new Set<(event: { matches: boolean }) => void>()
    return {
      listeners,
      addEventListener: (_type: 'change', listener: (event: { matches: boolean }) => void) => { listeners.add(listener) },
      removeEventListener: (_type: 'change', listener: (event: { matches: boolean }) => void) => { listeners.delete(listener) },
      change(matches: boolean) { for (const listener of listeners) listener({ matches }) },
    }
  }

  it('folds the tabs into the menu below Tailwind\'s lg', () => {
    expect(phoneMenuQuery).toBe('(width < 64rem)')
  })

  it('closes the menu when the window widens past lg, and not when it narrows', () => {
    const media = fakeMedia()
    let closed = 0
    closeMenuPastPhone(media, () => { closed++ })

    media.change(true)
    expect(closed).toBe(0)
    media.change(false)
    expect(closed).toBe(1)
  })

  it('stops listening once the header is gone', () => {
    const media = fakeMedia()
    const stop = closeMenuPastPhone(media, () => {})
    stop()
    expect(media.listeners.size).toBe(0)
  })
})

// Every administrator read treats a missing session and a non-administrator the same way.
describe('a refused admin read', () => {
  it('is one the server answered 401 or 403', () => {
    expect(refusedRead({ statusCode: 401 })).toBe(true)
    expect(refusedRead({ statusCode: 403 })).toBe(true)
    expect(refusedRead({ statusCode: 500 })).toBe(false)
    expect(refusedRead(null)).toBe(false)
    expect(refusedRead(undefined)).toBe(false)
  })
})

// Deleting a student asks for their Student number, so one slip can't delete the wrong student.
describe('confirming a student delete', () => {
  it('confirms when the typed number is the Student number', () => {
    expect(deleteConfirmed('SWB0042', 'SWB0042')).toBe(true)
  })

  it('confirms whatever the case, and with spaces around the number', () => {
    expect(deleteConfirmed('  swb0042 ', 'SWB0042')).toBe(true)
    expect(deleteConfirmed('Swb0042\t', 'SWB0042')).toBe(true)
  })

  it('does not confirm a near miss', () => {
    expect(deleteConfirmed('SWB0043', 'SWB0042')).toBe(false)
    expect(deleteConfirmed('SWB00420', 'SWB0042')).toBe(false)
    expect(deleteConfirmed('SWB 0042', 'SWB0042')).toBe(false)
    expect(deleteConfirmed('SWB004', 'SWB0042')).toBe(false)
    expect(deleteConfirmed('', 'SWB0042')).toBe(false)
  })
})

describe('the message of a refused request', () => {
  it('prefers what the server wrote over the generic status text', () => {
    const error = { statusMessage: 'Not Found', data: { statusMessage: 'No student has an account with that email.' } }
    expect(messageFrom(error, 'Try again.')).toBe('No student has an account with that email.')
    expect(messageFrom({ statusMessage: 'Not Found', data: { statusMessage: '' } }, 'Try again.')).toBe('Not Found')
    expect(messageFrom(new Error('offline'), 'Try again.')).toBe('Try again.')
  })
})
