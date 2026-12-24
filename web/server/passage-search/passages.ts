import { createHash } from 'node:crypto'
import type { Passage, PassageContent, PassageDocument } from './types'

export function documentKey(document: Pick<PassageDocument, 'courseId' | 'id'>): string {
  return createHash('sha256').update(JSON.stringify([document.courseId, document.id])).digest('hex')
}

export function identifyPassages(document: PassageDocument, passages: readonly PassageContent[]): Omit<Passage, 'score'>[] {
  const key = documentKey(document)
  return passages.map((passage, position) => ({
    ...passage,
    id: key + ':' + position,
    documentId: document.id,
    documentTitle: document.title,
    courseId: document.courseId,
  }))
}
