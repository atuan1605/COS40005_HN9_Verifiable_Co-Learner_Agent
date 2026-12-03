import { documentKey, identifyPassages } from './passages'
import { canReadPassage } from './access'
import type { Passage, PassageSearch } from './types'

export function createMemoryPassageSearch(): PassageSearch {
  const documents = new Map<string, Passage[]>()
  return {
    async indexDocument(document, passages) {
      const key = documentKey(document)
      if (!passages.length) documents.delete(key)
      else documents.set(key, identifyPassages(document, passages).map(passage => ({ ...passage, score: 0 })))
    },
    async search(courseId, query, limit, access) {
      if (!Number.isSafeInteger(limit) || limit <= 0 || !query.trim()) return []
      const words = query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
      return [...documents.values()].flat()
        .filter(passage => passage.courseId === courseId)
        .filter(passage => !access || (access.courseId === courseId && canReadPassage(passage, access)))
        .map(passage => ({ ...passage, score: words.filter(word => passage.text.toLowerCase().includes(word)).length }))
        .filter(passage => passage.score > 0)
        .sort((left, right) => right.score - left.score)
        .slice(0, limit)
    },
  }
}
