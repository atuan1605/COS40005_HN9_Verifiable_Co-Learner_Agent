import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { reviewSections, sectionInView } from '../../app/review/review-navigation'

describe('the section in view', () => {
  const headings = [
    { id: 'signals-heading', top: -900 },
    { id: 'mistakes-heading', top: -40 },
    { id: 'activity-heading', top: 600 },
  ]

  it('is the last section whose heading has scrolled up to the pinned row', () => {
    expect(sectionInView(headings, 100)).toBe('mistakes-heading')
  })

  it('counts a heading that sits exactly on the row as in view', () => {
    expect(sectionInView(headings, 600)).toBe('activity-heading')
  })

  it('is the first section before any heading reaches the row', () => {
    expect(sectionInView([{ id: 'a', top: 300 }, { id: 'b', top: 900 }], 100)).toBe('a')
  })

  // The last sections are too short to scroll up to the row, so at the end of
  // the page the heading on screen decides.
  const end = [
    { id: 'mistakes-heading', top: -300 },
    { id: 'conversation-heading', top: 200 },
    { id: 'activity-heading', top: 500 },
  ]

  it('at the end of the page, is the section the lecturer jumped to while its heading is on screen', () => {
    expect(sectionInView(end, 100, { end: { viewportHeight: 700, chosen: 'conversation-heading' } })).toBe('conversation-heading')
  })

  it('at the end of the page, is the last heading on screen when the lecturer scrolled there', () => {
    expect(sectionInView(end, 100, { end: { viewportHeight: 700, chosen: null } })).toBe('activity-heading')
    expect(sectionInView(end, 100, { end: { viewportHeight: 700, chosen: 'mistakes-heading' } })).toBe('activity-heading')
  })

  it('is nothing when the review has no sections', () => {
    expect(sectionInView([], 100)).toBeNull()
  })
})

function source(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8')
}

const page = source('../../app/pages/review/[studentNumber].vue')
const css = source('../../app/assets/css/main.css')
const pageAndSections = [page, ...['ConversationList', 'CoLearnerRunsTable', 'CourseProgressSection', 'InterviewsSection', 'LatestActivityTable']
  .map(name => source(`../../app/components/review/${name}.vue`))].join('\n')

describe('the Staff review section links', () => {
  it('jump to headings that are on the page', () => {
    for (const section of reviewSections({ mastery: true }))
      expect(pageAndSections).toContain(`id="${section.id}"`)
  })

  it('sit in a navigation landmark that marks the section in view as current', () => {
    const nav = page.match(/<nav\b[^>]*aria-label="Sections"[\s\S]*?<\/nav>/)?.[0]
    expect(nav).toBeDefined()
    expect(nav).toMatch(/:aria-current="[^"]*\? 'location'/)
    expect(nav).toMatch(/focus-visible:/)
    expect(nav).toMatch(/min-h-11/)
  })

  it('stay pinned under the staff navbar, whose height is one shared value', () => {
    expect(css).toMatch(/\.review-page, \.review-subpage \{ --pinned-header-height:/)
    expect(css).toMatch(/\.review-section-links \{[^}]*position: sticky[^}]*top: var\(--pinned-header-height\)/)
    expect(page).toMatch(/<ReviewNavbar @menu="menuOpen = \$event" \/>/)
    expect(page).toMatch(/<nav[^>]*class="[^"]*\breview-section-links\b/)
  })

  it('land each heading fully below the header and the row', () => {
    expect(css).toMatch(/\.review-page :is\(h2\[id\], \[id\^='submission-'\], \[id\^='event-'\]\) \{[^}]*scroll-margin-top: calc\(var\(--pinned-header-height\) \+ var\(--review-section-links-height\)/)
  })
})

describe('Back to the record', () => {
  it('appears after an evidence link is followed, and returns focus to the row', () => {
    expect(page).toMatch(/<button[^>]*v-if="recordRow && !menuOpen"[\s\S]*?Back to the record/)
    expect(page).toMatch(/function backToRecord\(\)[\s\S]*?\.focus\(/)
  })

  it('remembers the row only for evidence links in the record tables', () => {
    expect(page).toMatch(/closest\('td\.evidence'\)/)
  })
})

describe('the Staff review section links (list)', () => {
  it('list every section, in page order, with Course progress only when there is mastery', () => {
    expect(reviewSections({ mastery: true }).map(section => section.label)).toEqual([
      'Worth a look', 'Course progress', 'Daily plans', 'Learning pattern', 'Mistake records',
      'Co-learner agent runs', 'Submissions', 'Conversations', 'Interviews', 'Latest activity',
    ])
    expect(reviewSections({ mastery: false }).map(section => section.id)).not.toContain('course-progress-heading')
  })
})

describe('the section in view at the end of the page', () => {
  it('stays the section the lecturer jumped to when its heading reached the row', () => {
    const headings = [
      { id: 'mistakes-heading', top: -300 },
      { id: 'conversation-heading', top: 96 },
      { id: 'activity-heading', top: 500 },
    ]
    expect(sectionInView(headings, 100, { end: { viewportHeight: 700, chosen: 'conversation-heading' } })).toBe('conversation-heading')
  })
})
