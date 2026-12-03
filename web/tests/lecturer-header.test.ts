import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The lecturer header's phone layout and the one CSS value that gives its height. The layout
// itself (two rows at 360px and 390px, nothing overlapping) was checked by hand in a browser;
// these pin the contract the layout rests on.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const css = read('../app/assets/css/main.css')
const header = read('../app/components/lecturer/LecturerHeader.vue')
const signOut = read('../app/components/SignOutButton.vue')
const editor = read('../app/components/lecturer/CourseEditor.vue')
const page = read('../app/pages/lecturer.vue')

const rule = (selector: string, source = css) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return [...source.matchAll(new RegExp(`(?:^|\\n)\\s*${escaped} \\{([^}]*)\\}`, 'g'))].map(m => m[1])
}

describe('the pinned header height', () => {
  it('is set by the lecturer page for its own header, phone safe-area padding included', () => {
    expect(page).toMatch(/<div class="lecturer-page\b/)
    const values = rule('.lecturer-page').join('\n')
    expect(values).toMatch(/--pinned-header-height: calc\(max\(1rem, env\(safe-area-inset-top\)\) \+ 6\.5rem\)/)
    expect(values).toMatch(/--pinned-header-height: 6\.5rem/)
    expect(values).toMatch(/--pinned-header-height: 3\.5rem/)
  })

  it('is the lecturer header\'s own height, so the two cannot drift apart', () => {
    expect(header).toMatch(/<header class="lecturer-header\b/)
    expect(rule('.lecturer-header').join('\n')).toMatch(/height: var\(--pinned-header-height\)/)
  })

  it('is what the course editor\'s save bar pins under, at every width', () => {
    const saveBar = editor.match(/<div class="(course-editor-save-bar\b[^"]*)">/)?.[1]
    expect(saveBar).toBeDefined()
    expect(saveBar).toMatch(/(?:^| )top-\(--pinned-header-height\)(?: |$)/)
    expect(saveBar).not.toMatch(/top-\[|top-14/)
  })
})

describe('the course editor\'s save bar and edit panel', () => {
  it('fixes the save bar\'s height in one CSS value, two rows below 48rem', () => {
    expect(rule('.course-editor').join('\n')).toMatch(/--save-bar-height: calc\(3\.75rem \+ 1px\)/)
    expect(rule('.course-editor').join('\n')).toMatch(/--save-bar-height: calc\(6\.25rem \+ 1px\)/)
    expect(rule('.course-editor-save-bar').join('\n')).toMatch(/height: var\(--save-bar-height\)/)
    expect(editor).toMatch(/<section v-else class="course-editor\b/)
  })

  it('lands the edit panel clear of both the header and the save bar', () => {
    expect(rule('.course-editor-panel').join('\n'))
      .toMatch(/scroll-margin-top: calc\(var\(--pinned-header-height\) \+ var\(--save-bar-height\) \+ 1rem\)/)
    expect(editor).toMatch(/<div ref="panelTop" class="course-editor-panel\b/)
  })
})

describe('the lecturer header below lg', () => {
  it('lets the brand truncate while the Lecturer badge keeps its width', () => {
    const brand = header.match(/<p class="([^"]*)">\s*<span class="grid size-8/)?.[1]
    expect(brand).toMatch(/(?:^| )min-w-0(?: |$)/)
    expect(brand).toMatch(/(?:^| )flex-1(?: |$)/)
    expect(brand).toMatch(/lg:flex-none/)
    expect(header).toMatch(/<span class="truncate">Verifiable Co-Learner<\/span>/)
    expect(header).toMatch(/<span class="shrink-0[^"]*">\s*Lecturer\s*<\/span>/)
  })

  it('shows Sign out with its text label, and keeps the icon with a tooltip from lg', () => {
    const label = signOut.match(/<span\s+class="([^"]*)"[^>]*>Sign out<\/span>/)?.[1] ?? ''
    expect(label).toBeTruthy()
    // Every rule that hides or floats the label applies from lg only.
    for (const hidden of ['opacity-0', 'absolute', 'pointer-events-none'])
      expect(label.split(' ')).not.toContain(hidden)
    expect(label).toMatch(/lg:opacity-0/)
    expect(label).toMatch(/lg:absolute/)
  })

  it('puts the Administrator page link last in the tab row, after a divider', () => {
    const nav = header.match(/<nav\b[^>]*aria-label="Lecturer sections"[\s\S]*?<\/nav>/)?.[0] ?? ''
    const tail = nav.slice(nav.indexOf('</NuxtLink>') + '</NuxtLink>'.length)
    expect(tail).toMatch(/<template v-if="productOwner">\s*<span[^>]*class="[^"]*\bw-px\b[^"]*\blg:hidden\b[^"]*"[^>]*aria-hidden="true"/)
    expect(tail).toMatch(/<NuxtLink[^>]*to="\/admin"[^>]*class="[^"]*\blg:hidden\b[\s\S]*?Administrator page/)
  })

  it('keeps the Administrator page link beside Sign out from lg, as before', () => {
    const cluster = header.slice(header.lastIndexOf('</nav>'))
    expect(cluster).toMatch(/<NuxtLink\s+v-if="productOwner"\s+to="\/admin"\s+class="[^"]*\bhidden\b[^"]*\blg:inline-flex\b/)
  })
})
