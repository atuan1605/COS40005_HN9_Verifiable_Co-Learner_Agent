import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

function source(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8')
}

const lecturer = source('../../app/pages/lecturer.vue')
const review = source('../../app/pages/review/[studentNumber].vue')
const conversation = source('../../app/pages/review/conversation.vue')
const tracing = source('../../app/pages/review/knowledge-tracing.vue')
const coursePath = source('../../app/components/lecturer/CoursePath.vue')

describe('local times', () => {
  it.each([
    ['Course history', lecturer],
    ['the review conversation', conversation],
    ['Knowledge Tracing', tracing],
  ])('%s shows times in the viewer\'s zone, named, and drops the UTC note', (_, page) => {
    expect(page).toContain('useViewerTimeZone()')
    expect(page).toContain('zoneText(timeZone)')
    expect(page).not.toMatch(/times in UTC|\}\} UTC</)
    expect(page).not.toContain('timeZone: \'UTC\'')
  })
})

describe('Try again', () => {
  it.each([
    ['the lecturer page', lecturer],
    ['the Staff review', review],
    ['the review conversation', conversation],
    ['Knowledge Tracing', tracing],
  ])('%s offers Try again when unavailable, fetching again', (_, page) => {
    const notice = page.match(/<UnavailableNotice\b[^>]*>/)?.[0] ?? ''
    expect(notice).toMatch(/:pending="status === 'pending'"/)
    expect(notice).toMatch(/@retry="refresh\(\)"/)
    expect(page).toMatch(/const \{[^}]*\brefresh\b[^}]*\} = useFetch/)
  })
})

describe('module stops', () => {
  it('show each module\'s name clamped to two lines', () => {
    const name = coursePath.match(/<span\b[^>]*\bdata-stop-name\b[^>]*>\s*\{\{ stop\.name \}\}/)?.[0] ?? ''
    expect(name).toMatch(/class="[^"]*\bline-clamp-2\b/)
  })
})

describe('review conversation on a phone', () => {
  it('shrinks the portraits below 40rem so bubbles get the width', () => {
    const classLists = [...conversation.matchAll(/\sclass="([^"]*)"/g)].map(match => match[1].split(/\s+/))
    expect(classLists.some(list => list.includes('size-6') && list.includes('sm:size-10'))).toBe(true)
    expect(classLists.some(list => list.includes('max-w-full') && list.includes('sm:max-w-[96%]'))).toBe(true)
  })
})
