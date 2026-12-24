import { documentKey, identifyPassages } from './passages'
import { canReadPassage } from './access'
import type { ExtraMaterialIndex, ExtraMaterialRecord, Passage } from './types'

export function createMemoryPassageSearch(): ExtraMaterialIndex {
  const documents = new Map<string, Passage[]>()
  const records = new Map<string, ExtraMaterialRecord & { courseId: string }>()
  return {
    async files(courseId) {
      return [...records.values()].filter(record => record.courseId === courseId)
        .map(({ courseId: _courseId, ...record }) => record)
    },
    async recordFailure(document, reason) {
      const key = documentKey(document)
      documents.delete(key)
      records.set(key, { courseId: document.courseId, url: document.id, title: document.title, status: 'failed', error: reason })
    },
    async indexDocument(document, passages) {
      const key = documentKey(document)
      if (!passages.length) {
        documents.delete(key)
        records.delete(key)
        return
      }
      documents.set(key, identifyPassages(document, passages).map(passage => ({ ...passage, score: 0 })))
      records.set(key, { courseId: document.courseId, url: document.id, title: document.title, status: 'ready', error: null })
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
