import { describe, expect, it, vi } from 'vitest'
import { retrievePassages } from '../server/agents/retrieval'
import type { Passage, PassageSearch } from '../server/passage-search'

function passage(id: string, score: number): Passage {
  return { id, documentId: 'doc', documentTitle: 'Doc', courseId: 'course', text: 'text', section: 's', page: null, score }
}

// Finds a passing passage only for the queries listed in `hits`.
function searchFinding(hits: Record<string, number>): PassageSearch & { queries: string[] } {
  const queries: string[] = []
  return {
    queries,
    indexDocument: async () => {},
    search: async (_course, query) => {
      queries.push(query)
      return hits[query] === undefined ? [passage('low', 0.5)] : [passage(query, hits[query])]
    },
  }
}

describe('retrievePassages with a query rewriter', () => {
  it('does not ask the rewriter when the question itself finds a passage', async () => {
    const search = searchFinding({ 'what is slicing?': 0.9 })
    const rewrite = vi.fn(async () => ['list slicing'])
    const result = await retrievePassages(search, 'course', 'what is slicing?', 'Lists', undefined, rewrite)
    expect(rewrite).not.toHaveBeenCalled()
    expect(result.passages.map(item => item.id)).toEqual(['what is slicing?'])
  })

  it('searches the rewritten queries after the question finds nothing', async () => {
    const search = searchFinding({ 'python list slicing start stop': 0.85 })
    const rewrite = vi.fn(async () => ['python list slicing start stop', 'unused'])
    const result = await retrievePassages(search, 'course', 'how does that work?', 'Lists', undefined, rewrite)
    expect(rewrite).toHaveBeenCalledWith('how does that work?', 'Lists')
    expect(search.queries).toEqual(['how does that work?', 'python list slicing start stop'])
    expect(result.rounds).toHaveLength(2)
    expect(result.passages.map(item => item.id)).toEqual(['python list slicing start stop'])
  })

  it('caps the rounds at maxRewrites + 1', async () => {
    const search = searchFinding({})
    const rewrite = async () => ['one', 'two', 'three']
    const result = await retrievePassages(search, 'course', 'q', 'Lists', { k: 5, threshold: 0.8, maxRewrites: 2, maxPassages: 3 }, rewrite)
    expect(search.queries).toEqual(['q', 'one', 'two'])
    expect(result.passages).toEqual([])
  })

  it('falls back to the rule-based rewrites when the rewriter fails or returns none', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const rewrite of [async () => { throw new Error('down') }, async () => []]) {
      const search = searchFinding({})
      await retrievePassages(search, 'course', 'How does slicing work?', 'Lists', undefined, rewrite)
      expect(search.queries).toEqual(['How does slicing work?', 'slicing work', 'slicing work lists'])
    }
    error.mockRestore()
  })
})
