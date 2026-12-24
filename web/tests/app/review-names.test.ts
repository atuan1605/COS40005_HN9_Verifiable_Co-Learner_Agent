import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { hintUseText } from '../../app/review/pattern-text'

function source(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8')
}

const review = source('../../app/pages/review/[studentNumber].vue')
const progress = source('../../app/components/review/CourseProgressSection.vue')

// The markup of a section, from the element carrying its test id to the next section's.
function section(testId: string): string {
  const start = review.indexOf(`data-testid="${testId}"`)
  expect(start).toBeGreaterThan(-1)
  const end = review.indexOf('data-testid="', start + 1)
  return review.slice(start, end === -1 ? undefined : end)
}

// Everything the template prints between {{ }}.
function printed(markup: string): string[] {
  return [...markup.matchAll(/\{\{([\s\S]*?)\}\}/g)].map(match => match[1]!.trim())
}

describe('hint use in plain words', () => {
  it('names the most direct level reached, out of the three a module has', () => {
    expect(hintUseText([1])).toBe('hints up to level 1 of 3')
    expect(hintUseText([1, 2])).toBe('hints up to level 2 of 3')
    expect(hintUseText([3])).toBe('hints up to level 3 of 3')
  })
})

describe('the Staff review reads plainly', () => {
  it.each(['review-pattern', 'review-submissions'])('%s prints names, never a module or exercise id', (testId) => {
    const text = printed(section(testId))
    expect(text.length).toBeGreaterThan(0)
    for (const expression of text) {
      expect(expression).not.toMatch(/\b(moduleId|exerciseId)\b/)
      expect(expression).not.toMatch(/\btargetLabel\b|\.id\b/)
    }
  })

  it('describes hint use without the words "hint rungs"', () => {
    expect(section('review-pattern')).not.toMatch(/hint rungs/i)
    expect(section('review-pattern')).toContain('hintUseText(')
  })
})

describe('Course progress opens Knowledge Tracing', () => {
  const row = progress.match(/<li\b[\s\S]*?<\/li>/)?.[0] ?? ''

  it('makes the whole module row the link to that module\'s Knowledge Tracing', () => {
    expect(row).toMatch(/<li\b[^>]*>\s*<NuxtLink\b/)
    expect(row).toMatch(/<\/NuxtLink>\s*<\/li>/)
    expect(row.match(/<NuxtLink\b/g)).toHaveLength(1)
    expect(row).toContain('`/review/${studentNumber}/tracing/${module.moduleId}`')
  })

  it('is at least 44px tall and says "How mastery got here"', () => {
    const link = row.match(/<NuxtLink\b[^>]*>/)?.[0] ?? ''
    expect(link).toMatch(/class="[^"]*\bmin-h-11\b/)
    expect(row).toContain('How mastery got here')
  })

  it('keeps the mastery figure in the link\'s accessible name', () => {
    const link = row.match(/<NuxtLink\b[^>]*>/)?.[0] ?? ''
    expect(link).toMatch(/:aria-label="[^"]*percent\(module\.mastery\)[^"]*"/)
  })
})
