import { describe, expect, it } from 'vitest'
import { tabAfterKey } from '../../app/workspace/panel-tabs'

describe('panel tab keys', () => {
  it('ArrowRight moves to the next tab and wraps to the first', () => {
    expect(tabAfterKey('ArrowRight', 0, 3)).toBe(1)
    expect(tabAfterKey('ArrowRight', 2, 3)).toBe(0)
  })

  it('ArrowLeft moves to the previous tab and wraps to the last', () => {
    expect(tabAfterKey('ArrowLeft', 1, 3)).toBe(0)
    expect(tabAfterKey('ArrowLeft', 0, 3)).toBe(2)
  })

  it('Home and End go to the first and last tab', () => {
    expect(tabAfterKey('Home', 2, 3)).toBe(0)
    expect(tabAfterKey('End', 0, 3)).toBe(2)
  })

  it('with no tab selected, ArrowRight starts at the first', () => {
    expect(tabAfterKey('ArrowRight', -1, 3)).toBe(0)
  })

  it('other keys move nothing', () => {
    expect(tabAfterKey('Enter', 1, 3)).toBeNull()
    expect(tabAfterKey('ArrowDown', 1, 3)).toBeNull()
  })
})
