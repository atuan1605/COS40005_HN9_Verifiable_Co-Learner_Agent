import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

function source(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8')
}

const review = source('../../app/pages/review/[studentNumber].vue')
const runs = source('../../app/components/review/CoLearnerRunsTable.vue')
const activity = source('../../app/components/review/LatestActivityTable.vue')
const css = source('../../app/assets/css/main.css')

// The <table> … </table> that follows a section's heading id.
function tableAfter(text: string, headingId: string): string {
  const start = text.indexOf(`id="${headingId}"`)
  expect(start).toBeGreaterThan(-1)
  const table = text.slice(start).match(/<table[\s\S]*?<\/table>/)?.[0]
  expect(table).toBeDefined()
  return table!
}

const tables = {
  'Review signals': tableAfter(review, 'signals-heading'),
  'Mistake records': tableAfter(review, 'mistakes-heading'),
  'Co-learner run log': tableAfter(runs, 'co-learner-runs-heading'),
  'Latest activity': tableAfter(activity, 'activity-heading'),
}

describe('Staff review tables on phones', () => {
  it.each(Object.entries(tables))('%s shows each row as a card below 48rem', (_, table) => {
    expect(table).toMatch(/<table[^>]*class="[^"]*\breview-table\b/)
    expect(table).toMatch(/<td[^>]*class="[^"]*\blead\b/)
  })

  it.each(Object.entries(tables))('%s labels every meta cell, so a card reads without its header', (_, table) => {
    const cells = table.match(/<td\b[^>]*>/g) ?? []
    for (const cell of cells) {
      if (/class="[^"]*\b(lead|evidence|wide)\b/.test(cell)) continue
      expect(cell).toMatch(/data-label="[^"]+"/)
    }
  })

  it('puts the evidence link right after the summary or observation', () => {
    for (const table of [tables['Review signals'], tables['Mistake records'], tables['Co-learner run log']])
      expect(table).toMatch(/<td[^>]*class="[^"]*\bevidence\b/)
    expect(css).toMatch(/\.review-table tbody td\.lead \{[^}]*order: 1/)
    expect(css).toMatch(/\.review-table tbody td\.evidence \{[^}]*order: 2/)
  })

  it('keeps the tables as tables from 48rem up', () => {
    const block = css.match(/@media \(width < 48rem\) \{\s*\.review-table[\s\S]*?\n\}/)?.[0]
    expect(block).toBeDefined()
    expect(css.replace(block!, '')).not.toContain('.review-table')
  })

  it('makes event-number links, evidence links and "Show" at least 44px tall on phones', () => {
    const links = [...Object.values(tables).join('').matchAll(/<(?:a|NuxtLink)\b[^>]*>/g)].map(match => match[0])
    expect(links.length).toBeGreaterThan(0)
    for (const link of links) expect(link).toMatch(/max-md:min-h-11/)
    const show = runs.match(/<summary\b[^>]*>\s*Show/)?.[0]
    expect(show).toMatch(/max-md:py-3\.5/)
  })

  it('keeps a run\'s raw output folded until opened', () => {
    expect(tables['Co-learner run log']).toMatch(/<details\b[^>]*v-if="run\.rawOutput"/)
    expect(tables['Co-learner run log']).not.toMatch(/<details\b[^>]*\sopen\b/)
  })
})
