import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const home = readFileSync(new URL('../app/pages/home.vue', import.meta.url), 'utf8')
const css = readFileSync(new URL('../app/assets/css/main.css', import.meta.url), 'utf8')

function token(name: string): string {
  const match = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`, 'i'))
  if (!match) throw new Error(`no token ${name}`)
  return match[1]!
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

describe('Home on phones', () => {
  it('measures the contrast of known colours', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 1)
  })

  it('draws the muted half of "Why a co-learner" at 3:1 or better on its ground', () => {
    const step = home.match(/Learn deeper, <span class="text-(ink-\d+)">/)?.[1]
    expect(step).toBeDefined()
    // The ground is ink-50 at 70% over paper; ink-100 is a darker bound than the real ground.
    expect(contrast(token(step!), token('ink-100'))).toBeGreaterThanOrEqual(3)
  })

  it('shows every section link in a sideways-scrolling row below 48rem, each 44px tall', () => {
    const row = home.match(/<nav aria-label="Sections"[^>]*>[\s\S]*?<\/nav>/)?.[0]
    expect(row).toBeDefined()
    expect(row).toMatch(/md:hidden/)
    expect(row).toMatch(/overflow-x-auto/)
    expect(row).toMatch(/min-h-11/)
  })

  it('stops each section clear of the taller phone header', () => {
    expect(home).toMatch(/const section = '[^']*max-md:scroll-mt-28[^']*md:scroll-mt-16/)
  })
})
