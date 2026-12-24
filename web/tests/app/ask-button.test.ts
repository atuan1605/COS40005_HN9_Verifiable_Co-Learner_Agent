import { describe, expect, it } from 'vitest'
import { askButtonPlace } from '../../app/workspace/ask-button'

const viewport = { width: 400, height: 800 }
const button = { width: 70, height: 44 }

describe('askButtonPlace', () => {
  it('sits just below the selection, at its left edge', () => {
    expect(askButtonPlace({ top: 100, bottom: 120, left: 50 }, button, viewport)).toEqual({ x: 50, y: 128 })
  })

  it('goes above the selection when there is no room below', () => {
    expect(askButtonPlace({ top: 740, bottom: 760, left: 50 }, button, viewport)).toEqual({ x: 50, y: 688 })
  })

  it('stays inside the viewport at the right and left edges', () => {
    expect(askButtonPlace({ top: 100, bottom: 120, left: 380 }, button, viewport).x).toBe(322)
    expect(askButtonPlace({ top: 100, bottom: 120, left: -20 }, button, viewport).x).toBe(8)
  })

  it('uses the measured size, so a wider button moves further in', () => {
    expect(askButtonPlace({ top: 100, bottom: 120, left: 380 }, { width: 120, height: 44 }, viewport).x).toBe(272)
  })
})
