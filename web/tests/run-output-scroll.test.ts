import { describe, expect, it } from 'vitest'
import { runOutputScroll } from '../app/workspace/run-output'

describe('Run output scroll', () => {
  it('on a phone, a finished Run scrolls its output smoothly into view', () => {
    expect(runOutputScroll({ isPhone: true, reducedMotion: false })).toEqual({ behavior: 'smooth', block: 'nearest' })
  })

  it('under reduced motion the scroll is instant', () => {
    expect(runOutputScroll({ isPhone: true, reducedMotion: true })).toEqual({ behavior: 'auto', block: 'nearest' })
  })

  it('on a wider screen nothing scrolls', () => {
    expect(runOutputScroll({ isPhone: false, reducedMotion: false })).toBeNull()
  })
})
