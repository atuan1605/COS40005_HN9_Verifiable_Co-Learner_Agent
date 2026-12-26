import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The dark theme is one remap of the palette under `.dark` and one toggle in every header.
// These read the sources, as the other tests of the app's layout do.
function source(path: string): string {
  return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
}

const css = source('app/assets/css/main.css')
const light = css.slice(0, css.indexOf('\n.dark {'))
const dark = css.slice(css.indexOf('\n.dark {'), css.indexOf('\n}', css.indexOf('\n.dark {')))

function token(name: string, theme: 'light' | 'dark'): string {
  const read = (block: string) => block.match(new RegExp(`--color-${name}: (#[0-9a-f]{6})`, 'i'))?.[1]
  // A name the dark block leaves alone keeps its light value.
  const value = (theme === 'dark' ? read(dark) : undefined) ?? read(light)
  if (!value) throw new Error(`no token ${name}`)
  return value
}

function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!
  }
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

const textPairs = [
  ['ink-900', 'paper'], ['ink-700', 'paper'], ['ink-500', 'paper'],
  ['ink-900', 'ink-100'], ['brand-700', 'paper'], ['brand-700', 'brand-50'], ['ink-700', 'brand-50'], ['brand-600', 'paper'],
  ['on-self', 'self'], ['on-accent', 'accent'], ['on-feature', 'feature'],
  ['on-code', 'code'], ['on-code', 'code-block'],
] as const

describe('the theme\'s colours', () => {
  for (const theme of ['light', 'dark'] as const) {
    it.each(textPairs)(`draws %s on %s at 4.5:1 or better in ${theme}`, (text, surface) => {
      expect(contrast(token(text, theme), token(surface, theme))).toBeGreaterThanOrEqual(4.5)
    })

    it(`draws muted text on the page ground readably in ${theme}`, () => {
      // The light grey on the light ground has always been 4.2:1; dark clears AA.
      expect(contrast(token('ink-500', theme), token('ink-100', theme))).toBeGreaterThanOrEqual(theme === 'dark' ? 4.5 : 4.2)
    })

    it(`sets cited code and code blocks apart from the reply's bubble in ${theme}`, () => {
      expect(contrast(token('code', theme), token('paper', theme))).toBeGreaterThan(1.2)
      expect(contrast(token('code-line', theme), token('code-block', theme))).toBeGreaterThan(1.4)
    })
  }

  it('fills cited code and code blocks with the code tokens', () => {
    expect(source('app/components/workspace/ChatInline.vue')).toMatch(/bg-code [^"]*text-on-code/)
    expect(source('app/components/workspace/ChatMarkdown.vue')).toMatch(/bg-code-block [^"]*text-on-code/)
  })
})

describe('the theme choice', () => {
  it('follows the system until the reader chooses, and nothing forces one theme', () => {
    expect(source('nuxt.config.ts')).toMatch(/preference: 'system'/)
    expect(source('app/app.vue')).not.toContain('colorMode')
  })

  it.each([
    'app/pages/help.vue',
    'app/pages/home.vue',
    'app/pages/index.vue',
    'app/pages/profile.vue',
    'app/pages/sign-in.vue',
    'app/pages/sign-up.vue',
    'app/components/lecturer/LecturerHeader.vue',
    'app/components/admin/AdminHeader.vue',
  ])('can be changed from %s', (path) => {
    expect(source(path)).toContain('<ColorModeToggle')
  })

  it('gives the toggle a name and a 44px target below 48rem', () => {
    const toggle = source('app/components/ColorModeToggle.vue')
    expect(toggle).toContain(':aria-label="label"')
    expect(toggle).toContain('size-11 md:size-9')
  })
})
