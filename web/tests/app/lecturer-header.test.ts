import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The lecturer header's phone layout and the one CSS value that gives its height. The layout
// itself (one row and a burger menu at 360px and 390px) was checked in a headless browser;
// these pin the contract the layout rests on.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const css = read('../../app/assets/css/main.css')
const header = read('../../app/components/lecturer/LecturerHeader.vue')
const signOut = read('../../app/components/SignOutButton.vue')
const editor = read('../../app/components/lecturer/CourseEditor.vue')
const page = read('../../app/pages/lecturer.vue')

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
    const values = rule('.lecturer-page, .review-page, .review-subpage').join('\n')
    expect(values).toMatch(/--pinned-header-height: calc\(max\(1rem, env\(safe-area-inset-top\)\) \+ 3\.75rem\)/)
    expect(values).toMatch(/--pinned-header-height: 3\.75rem/)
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
    expect(classes(classOf(header, 'p'))).toContain('min-w-0')
    expect(header).toMatch(/<span\b[^>]*class="[^"]*\btruncate\b[^"]*"[^>]*>\s*Verifiable Co-Learner Agent\s*<\/span>/)
    expect(header).toMatch(/<span\b[^>]*class="[^"]*\bshrink-0\b[^"]*"[^>]*>\s*Lecturer\s*<\/span>/)
  })

  it('folds the tabs into a menu behind a burger button, as on the administrator header', () => {
    const burger = header.match(/<button\b[^>]*ref="menuButton"[^>]*>/)?.[0] ?? ''
    expect(classes(burger.match(/\sclass="([^"]*)"/)?.[1] ?? '')).toContain('lg:hidden')
    expect(burger).toMatch(/:aria-expanded="menuOpen"/)
    expect(burger).toMatch(/aria-controls="lecturer-menu"/)
    expect(burger).toMatch(/:aria-label="menuOpen \? 'Close menu' : 'Open menu'"/)
    // The tab row and the Sign out cluster show from lg only.
    const tabRow = classes(classOf(header, 'nav'))
    expect(tabRow).toEqual(expect.arrayContaining(['hidden', 'lg:flex']))
    expect(header).toMatch(/usePhoneMenu\(/)
  })

  it('opens the menu right under the header, with every tab, the Administrator page link and Sign out', () => {
    const menu = header.slice(header.indexOf('id="lecturer-menu"'))
    expect(classes(classOf(header, 'div', attributes => attributes.includes('id="lecturer-menu"')))).toEqual(expect.arrayContaining(['top-(--pinned-header-height)', 'lg:hidden']))
    expect(menu).toMatch(/v-for="\(item, index\) in lecturerTabs"/)
    expect(menu).toMatch(/<NuxtLink[^>]*v-if="productOwner"[^>]*to="\/admin"[\s\S]*?Administrator page/)
    expect(menu).toMatch(/@click="signOut"[\s\S]*?Sign out/)
  })

  it('links to the profile from lg and in the phone menu', () => {
    const [bar, menu] = header.split('id="lecturer-menu"')
    expect(bar).toMatch(/<NuxtLink[^>]*to="\/profile"[^>]*aria-label="Profile"/)
    expect(menu).toMatch(/<NuxtLink[^>]*to="\/profile"[^>]*class="[^"]*min-h-12/)
  })

  it('opens its tabs on the lecturer page from any page that shows it', () => {
    expect(header.match(/:to="\{ path: '\/lecturer', query: tabQuery\(item\.key\) \}"/g)).toHaveLength(2)
  })

  it('makes the page under the open menu inert', () => {
    expect(page).toMatch(/<LecturerHeader\b[^>]*@menu="menuOpen = \$event"/)
    expect(page).toMatch(/<main :inert="menuOpen"/)
  })

  it('keeps the Administrator page link beside Sign out from lg, as before', () => {
    const cluster = header.slice(header.lastIndexOf('</nav>', header.indexOf('id="lecturer-menu"')))
    const link = classes(classOf(cluster, 'NuxtLink', attributes => attributes.includes('to="/admin"') && attributes.includes('v-if="productOwner"')))
    expect(link).toEqual(expect.arrayContaining(['inline-flex']))
    expect(cluster).toMatch(/<div class="ml-auto hidden shrink-0 items-center gap-1 lg:flex xl:gap-3">/)
  })
})
