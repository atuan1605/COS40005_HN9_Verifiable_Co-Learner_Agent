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

// The class list of the first `<tag …>` whose attributes satisfy `has`, wherever its class sits among
// them; '' when there is none.
const classOf = (source: string, tag: string, has: (attributes: string) => boolean = () => true) => {
  for (const [attributes] of source.matchAll(new RegExp(`<${tag}\\b[^>]*>`, 'g'))) {
    if (has(attributes)) return attributes.match(/\sclass="([^"]*)"/)?.[1] ?? ''
  }
  return ''
}
const classes = (list: string) => list.split(/\s+/)
const withClass = (name: string) => (attributes: string) => classes(attributes.match(/\sclass="([^"]*)"/)?.[1] ?? '').includes(name)

const rule = (selector: string, source = css) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return [...source.matchAll(new RegExp(`(?:^|\\n)\\s*${escaped} \\{([^}]*)\\}`, 'g'))].map(m => m[1])
}

describe('the pinned header height', () => {
  it('is set by the lecturer page for its own header, phone safe-area padding included', () => {
    expect(classOf(page, 'div', withClass('lecturer-page'))).not.toBe('')
    const values = rule('.lecturer-page').join('\n')
    expect(values).toMatch(/--pinned-header-height: calc\(max\(1rem, env\(safe-area-inset-top\)\) \+ 6\.5rem\)/)
    expect(values).toMatch(/--pinned-header-height: 6\.5rem/)
    expect(values).toMatch(/--pinned-header-height: 3\.5rem/)
  })

  it('is the lecturer header\'s own height, so the two cannot drift apart', () => {
    expect(classes(classOf(header, 'header'))).toContain('lecturer-header')
    expect(rule('.lecturer-header').join('\n')).toMatch(/height: var\(--pinned-header-height\)/)
  })

  it('is what the course editor\'s save bar pins under, at every width', () => {
    const saveBar = classes(classOf(editor, 'div', withClass('course-editor-save-bar')))
    expect(saveBar).toContain('top-(--pinned-header-height)')
    expect(saveBar.filter(name => /^top-(?:\[|14$)/.test(name))).toEqual([])
  })
})

describe('the course editor\'s save bar and edit panel', () => {
  it('fixes the save bar\'s height in one CSS value, two rows below 48rem', () => {
    expect(rule('.course-editor').join('\n')).toMatch(/--save-bar-height: calc\(3\.75rem \+ 1px\)/)
    expect(rule('.course-editor').join('\n')).toMatch(/--save-bar-height: calc\(6\.25rem \+ 1px\)/)
    expect(rule('.course-editor-save-bar').join('\n')).toMatch(/height: var\(--save-bar-height\)/)
    expect(classOf(editor, 'section', withClass('course-editor'))).not.toBe('')
  })

  it('lands the edit panel clear of both the header and the save bar', () => {
    expect(rule('.course-editor-panel').join('\n'))
      .toMatch(/scroll-margin-top: calc\(var\(--pinned-header-height\) \+ var\(--save-bar-height\) \+ 1rem\)/)
    expect(classes(classOf(editor, 'div', attributes => attributes.includes('ref="panelTop"')))).toContain('course-editor-panel')
  })
})

describe('the lecturer header below lg', () => {
  it('lets the brand truncate while the Lecturer badge keeps its width', () => {
    // The brand is the header's first paragraph.
    const brand = classes(classOf(header, 'p'))
    expect(brand).toEqual(expect.arrayContaining(['min-w-0', 'flex-1', 'lg:flex-none']))
    expect(header).toMatch(/<span\b[^>]*class="[^"]*\btruncate\b[^"]*"[^>]*>\s*Verifiable Co-Learner\s*<\/span>/)
    expect(header).toMatch(/<span\b[^>]*class="[^"]*\bshrink-0\b[^"]*"[^>]*>\s*Lecturer\s*<\/span>/)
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
    const link = classes(classOf(cluster, 'NuxtLink', attributes => attributes.includes('to="/admin"') && attributes.includes('v-if="productOwner"')))
    expect(link).toEqual(expect.arrayContaining(['hidden', 'lg:inline-flex']))
  })
})
