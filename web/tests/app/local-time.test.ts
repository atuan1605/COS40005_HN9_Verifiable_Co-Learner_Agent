import { describe, expect, it } from 'vitest'
import { dateTimeText, stampText, zoneText } from '../../app/staff/local-time'
import { timeText } from '../../app/staff/time-text'

const at = '2026-11-16T23:30:00Z'

describe('zoneText', () => {
  it('names the zone and its offset on the day', () => {
    expect(zoneText('Asia/Ho_Chi_Minh', new Date(at))).toBe('Indochina Time (GMT+7)')
    // Melbourne is on summer time in November.
    expect(zoneText('Australia/Melbourne', new Date(at))).toBe('Australian Eastern Time (GMT+11)')
  })

  it('calls UTC plainly', () => {
    expect(zoneText('UTC', new Date(at))).toBe('UTC')
    expect(zoneText('Etc/UTC', new Date(at))).toBe('UTC')
  })
})

describe('dateTimeText', () => {
  it('writes the day and clock in the zone given', () => {
    expect(dateTimeText(at, 'UTC')).toBe('Nov 16, 2026, 11:30 PM')
    // Already the 17th in Hanoi.
    expect(dateTimeText(at, 'Asia/Ho_Chi_Minh')).toBe('Nov 17, 2026, 6:30 AM')
  })
})

describe('stampText', () => {
  it('writes a compact day and 24-hour clock in the zone given', () => {
    expect(stampText(at, 'UTC')).toBe('2026-11-16 23:30')
    expect(stampText(at, 'Asia/Ho_Chi_Minh')).toBe('2026-11-17 06:30')
    expect(stampText('2026-03-05T00:05:00Z', 'America/New_York')).toBe('2026-03-04 19:05')
  })
})

describe('timeText', () => {
  it('writes a record time in UTC, or says it was not kept', () => {
    expect(timeText(at)).toBe('Nov 16, 2026, 11:30 PM')
    expect(timeText(null)).toBe('Before times were kept')
  })
})
