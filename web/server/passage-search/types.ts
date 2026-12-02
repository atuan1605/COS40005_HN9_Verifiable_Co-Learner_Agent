export interface SupplementaryDocument {
  id: string
  courseId: string
  title: string
  authors: string[]
}

export interface PassageContent {
  text: string
  section: string
  // One-based PDF page. Markdown and text do not have pages.
  page: number | null
}

export interface Passage extends PassageContent {
  id: string
  documentId: string
  documentTitle: string
  courseId: string
  score: number
}

export interface PassageSearch {
  // Replaces all passages for this document within its course. An empty list clears it.
  indexDocument: (document: SupplementaryDocument, passages: readonly PassageContent[]) => Promise<void>
  // Results are ordered by decreasing relevance. An absent corpus returns [].
  search: (courseId: string, query: string, limit: number) => Promise<Passage[]>
}

export type Embed = (texts: readonly string[], kind: 'query' | 'passage') => Promise<number[][]>
