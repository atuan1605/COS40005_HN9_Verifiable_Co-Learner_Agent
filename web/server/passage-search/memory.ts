import { documentKey } from './local'
import type { Passage, PassageSearch } from './types'

export function createMemoryPassageSearch(): PassageSearch {
  const documents = new Map<string, Passage[]>()
  return {
    async indexDocument(document, passages) {
      if (passages.length === 0) throw new Error('The document contains no passages.')
      const key = documentKey(document)
      documents.set(key, passages.map((passage, position) => ({
        ...passage,
        id: key + ':' + position,
        documentId: document.id,
        documentTitle: document.title,
        courseId: document.courseId,
        score: 0,
      })))
    },
    async search(courseId, query, limit) {
      if (!Number.isSafeInteger(limit) || limit <= 0 || !query.trim()) return []
      const words = query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
      return [...documents.values()].flat()
        .filter(passage => passage.courseId === courseId)
        .map(passage => ({ ...passage, score: words.filter(word => passage.text.toLowerCase().includes(word)).length }))
        .filter(passage => passage.score > 0)
        .sort((left, right) => right.score - left.score)
        .slice(0, limit)
    },
  }
}
