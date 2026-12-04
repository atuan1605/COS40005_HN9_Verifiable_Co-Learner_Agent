import { createHash } from 'node:crypto'
import type { Passage, PassageContent, SupplementaryDocument } from './types'

export function documentKey(document: Pick<SupplementaryDocument, 'courseId' | 'id'>): string {
  return createHash('sha256').update(JSON.stringify([document.courseId, document.id])).digest('hex')
}

export function identifyPassages(document: SupplementaryDocument, passages: readonly PassageContent[]): Omit<Passage, 'score'>[] {
  const key = documentKey(document)
  return passages.map((passage, position) => {
    const access = passage.access ?? document.access
    return {
      ...passage,
      ...(access ? { access: { ...access } } : {}),
      id: key + ':' + position,
      documentId: document.id,
      documentTitle: document.title,
      courseId: document.courseId,
    }
  })
}
