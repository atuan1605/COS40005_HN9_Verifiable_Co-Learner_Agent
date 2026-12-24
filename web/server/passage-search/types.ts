// Curated by the document owner, never inferred from retrieved text or chosen by
// a research model. Missing metadata grants no authorized access.
export interface PassageAccess {
  moduleId: string
  studentVisible: boolean
}

export interface PassageAccessScope {
  courseId: string
  moduleIds: readonly string[]
}

export interface SupplementaryDocument {
  id: string
  courseId: string
  title: string
  authors: string[]
  access?: PassageAccess
}

export interface PassageContent {
  access?: PassageAccess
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
  // An access scope filters before ranking. Omitted, legacy course-only search remains unchanged.
  search: (courseId: string, query: string, limit: number, access?: PassageAccessScope) => Promise<Passage[]>
}

// What the index holds about one file: searchable, or why it could not be indexed.
export interface ExtraMaterialRecord {
  url: string
  title: string
  status: 'ready' | 'failed'
  error: string | null
}

// The stored index of the Extra Materials, which also keeps each file's indexing status.
export interface ExtraMaterialIndex extends PassageSearch {
  files: (courseId: string) => Promise<ExtraMaterialRecord[]>
  // Clears the file's passages and records why it has none.
  recordFailure: (document: SupplementaryDocument, reason: string) => Promise<void>
}

// The only search capability handed to adaptive research: its scope is bound
// by the server, so an action supplies a query, never a course or access filter.
export interface AuthorizedPassageSearch {
  search: (query: string, limit: number) => Promise<Passage[]>
}

export type Embed = (texts: readonly string[], kind: 'query' | 'passage') => Promise<number[][]>
