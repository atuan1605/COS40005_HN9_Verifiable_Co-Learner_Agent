import { describe, expect, it } from 'vitest'
import type { RoadmapModule } from '#shared/turn'
import { groupByPart, partLabel } from '../../app/workspace/course-parts'

function module(id: string, part: string): RoadmapModule {
  return { id, name: id, part, summary: '', current: false, available: true, state: 'open', mastery: 0 }
}

describe('part labels', () => {
  it('keeps a part name that already starts with its number', () => {
    expect(partLabel('Part 1: First programs', 1)).toBe('Part 1: First programs')
  })

  it('adds the number to a part name that has none', () => {
    expect(partLabel('First programs', 2)).toBe('Part 2: First programs')
  })

  it('groups consecutive modules of one part, in roadmap order', () => {
    const groups = groupByPart([module('a', 'Part 1: X'), module('b', 'Part 1: X'), module('c', 'Y')])
    expect(groups.map(group => [group.label, group.modules.map(m => m.id)])).toEqual([
      ['Part 1: X', ['a', 'b']],
      ['Part 2: Y', ['c']],
    ])
  })
})
