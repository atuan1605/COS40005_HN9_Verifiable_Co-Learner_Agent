import { describe, expect, it } from 'vitest'
import { lecturerTabOf } from '../app/lecturer/tabs'

describe('lecturerTabOf', () => {
  it('opens the tab the query names', () => {
    expect(lecturerTabOf('insights')).toBe('insights')
    expect(lecturerTabOf('settings')).toBe('settings')
  })

  it('falls back to Students with no tab or one it does not know', () => {
    expect(lecturerTabOf(undefined)).toBe('students')
    expect(lecturerTabOf('overview')).toBe('students')
    expect(lecturerTabOf(['insights'])).toBe('students')
  })
})
