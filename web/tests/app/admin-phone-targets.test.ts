import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The admin pages on a phone, read from their templates as tests/home-phone.test.ts does:
// below 48rem (Tailwind's md) every target is 44px tall and drawer text is 14px or larger.
function source(path: string): string {
  return readFileSync(new URL(`../../app/${path}`, import.meta.url), 'utf8')
}

function hasClass(classes: string | undefined, name: string): boolean {
  return (classes ?? '').split(/\s+/).includes(name)
}

describe('Admin tap targets on phones', () => {
  it('makes the icon copy-ID control 44px square below 48rem and keeps it small on desktop', () => {
    const copy = source('components/admin/CopyIdButton.vue')
    const iconClass = copy.match(/: '(inline-flex[^']*)'/)?.[1]
    expect(hasClass(iconClass, 'size-11')).toBe(true)
    expect(hasClass(iconClass, 'md:size-6')).toBe(true)
  })

  it('keeps the label in a worded copy button\'s accessible name, beside its visible words', () => {
    const copy = source('components/admin/CopyIdButton.vue')
    expect(copy).toMatch(/<span\s+v-if="text"\s+class="sr-only"\s*>\{\{ ` \(\$\{label\}\)` \}\}<\/span>/)
  })

  it('names the student on each phone decision card\'s Copy ID button', () => {
    const decisions = source('pages/admin/index.vue')
    const button = decisions.match(/<CopyIdButton\b(?:(?!\/>)[\s\S])*?text="Copy ID"(?:(?!\/>)[\s\S])*\/>/)?.[0]
    expect(button).toMatch(/:label="copyIdLabel\(decision\)"/)
  })

  it('makes each Staff access log Student number link 44px tall below 48rem', () => {
    const log = source('pages/admin/access-log.vue')
    const link = log.match(/<NuxtLink\s+v-if="entry\.studentNumber"[\s\S]*?class="([^"]*)"/)?.[1]
    expect(hasClass(link, 'inline-flex')).toBe(true)
    expect(hasClass(link, 'min-h-11')).toBe(true)
    expect(hasClass(link, 'md:min-h-0')).toBe(true)
  })

  it('wraps the VerifyShield switch with its visible label, so tapping the label toggles it', () => {
    const shield = source('components/admin/VerifyShieldSwitch.vue')
    // A label's first labelable descendant is the control it activates: here, the switch.
    const label = shield.match(/<label\b[^>]*>([\s\S]*?)<\/label>/)?.[1]
    expect(label).toBeDefined()
    expect(label!.indexOf('role="switch"')).toBeGreaterThan(-1)
    expect(label).toMatch(/>VerifyShield</)
    expect(label!.indexOf('<button')).toBe(label!.search(/<(button|input|select|textarea)\b/))
  })

  it('makes the VerifyShield switch itself 44px tall', () => {
    const shield = source('components/admin/VerifyShieldSwitch.vue')
    const button = shield.match(/<button\b[^>]*role="switch"[^>]*>/)?.[0]
    const classes = button?.match(/\sclass="([^"]*)"/)?.[1]
    expect(hasClass(classes, 'h-11')).toBe(true)
  })
})

describe('The rule-check drawer on a phone', () => {
  const drawer = source('components/admin/VerdictDrawer.vue')
  const template = drawer.slice(drawer.indexOf('<template>'), drawer.lastIndexOf('</template>'))
  const classes = [...template.matchAll(/\sclass="([^"]*)"/g)].flatMap(match => match[1]!.split(/\s+/))
  const small = /^text-(xs|\[\d+px\])(\/\d+)?$/

  it('sets no text below 14px outside the md breakpoint', () => {
    expect(classes.filter(name => small.test(name))).toEqual([])
  })

  it('keeps the desktop drawer at its small text from 48rem', () => {
    expect(classes.filter(name => name.startsWith('md:') && small.test(name.slice(3))).length).toBeGreaterThan(0)
  })
})

describe('Settings fields on a phone keyboard', () => {
  // UInput passes these attributes on to its native input.
  it.each(['baseUrl', 'modelName', 'teacherModelName', 'coLearnerModelName', 'interviewerModelName', 'assistantModelName'])('leaves %s as typed', (name) => {
    const settings = source('pages/admin/settings.vue')
    const field = settings.match(new RegExp(`<UInput\\b(?:(?!/>)[\\s\\S])*?name="${name}"(?:(?!/>)[\\s\\S])*/>`))?.[0]
    expect(field).toBeDefined()
    expect(field).toMatch(/\sautocapitalize="none"/)
    expect(field).toMatch(/\sautocorrect="off"/)
    expect(field).toMatch(/\sspellcheck="false"/)
  })
})

describe('Admin phone menu', () => {
  // The header is 3.75rem tall plus the phone-safe-top padding, max(1rem, the safe-area inset).
  // The menu opens right under it, so it never covers the bottom of the header.
  it('opens below the whole header, padding included', () => {
    const header = source('components/admin/AdminHeader.vue')
    expect(header).toMatch(/<header\s+class="phone-safe-top /)
    const menuClass = header.match(/id="admin-menu"[\s\S]*?class="([^"]*)"/)?.[1]
    expect(hasClass(menuClass, 'top-[calc(3.75rem+max(1rem,env(safe-area-inset-top)))]')).toBe(true)
  })
})
