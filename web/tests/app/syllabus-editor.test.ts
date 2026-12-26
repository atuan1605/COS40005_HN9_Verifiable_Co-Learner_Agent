import { describe, expect, it } from 'vitest'
import { descriptionFrom, descriptionText } from '../../app/lecturer/syllabus'

const description = { learn: ['Write programs', 'Use loops'], audience: ['First-year students'], languages: ['Python 3'], expectedHours: 30 }

describe('the Syllabus fields', () => {
  it('read back as the description they were filled from', () => {
    expect(descriptionFrom(descriptionText(description))).toEqual(description)
  })

  it('take one item a line, without blank lines or outer spaces', () => {
    expect(descriptionFrom({ ...descriptionText(description), learn: ' Use loops \n\n  Use lists\n' })?.learn).toEqual(['Use loops', 'Use lists'])
  })

  it('leave the description out when all are empty, and keep a half-filled one for the editor to report', () => {
    expect(descriptionFrom(descriptionText(undefined))).toBeUndefined()
    expect(descriptionFrom({ ...descriptionText(undefined), learn: 'Use loops' })).toEqual({ learn: ['Use loops'], audience: [], languages: [], expectedHours: 0 })
  })
})
