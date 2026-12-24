import { describe, expect, it } from 'vitest'
import { clampStudyPanelWidth, initialStudyPanelWidths, studyPanelBounds } from '../../app/workspace/layout'

describe('study panel widths', () => {
  it('starts at the original column widths', () => {
    expect(initialStudyPanelWidths()).toEqual({ roadmap: 220, conversation: 360 })
  })

  it.each(['roadmap', 'conversation'] as const)('keeps the %s width within its bounds', (panel) => {
    const { min, max, initial } = studyPanelBounds[panel]
    expect(clampStudyPanelWidth(panel, min - 100)).toBe(min)
    expect(clampStudyPanelWidth(panel, max + 100)).toBe(max)
    expect(clampStudyPanelWidth(panel, min + 10.4)).toBe(min + 10)
    expect(clampStudyPanelWidth(panel, Number.NaN)).toBe(initial)
  })
})
