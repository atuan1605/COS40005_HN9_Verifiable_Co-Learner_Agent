import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

function source(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8')
}

const lecturer = source('../app/pages/lecturer.vue')
const review = source('../app/pages/review/[studentNumber].vue')
const conversation = source('../app/pages/review/conversation.vue')
const tracing = source('../app/pages/review/knowledge-tracing.vue')
const coursePath = source('../app/components/lecturer/CoursePath.vue')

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
    expect(page).toMatch(/<UnavailableNotice v-else-if="(unavailable|error)" :pending="status === 'pending'" @retry="refresh\(\)">/)
    expect(page).toMatch(/const \{ data, error, status, refresh \} = useFetch/)
  })
})

describe('module stops', () => {
  it('show each module\'s name clamped to two lines', () => {
    expect(coursePath).toMatch(/<span class="line-clamp-2 [^"]*" data-stop-name>\{\{ stop\.name \}\}<\/span>/)
  })
})

describe('review conversation on a phone', () => {
  it('shrinks the portraits below 40rem so bubbles get the width', () => {
    expect(conversation).toMatch(/class="mt-0\.5 size-6 [^"]*sm:size-10"/)
    expect(conversation).toMatch(/class="flex max-w-full [^"]*sm:max-w-\[96%\]/)
  })
})
