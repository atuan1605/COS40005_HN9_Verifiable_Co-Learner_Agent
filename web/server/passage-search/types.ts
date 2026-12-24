// One file of the Extra Materials. Its id is the file's url in the published course spec.
export interface PassageDocument {
  id: string
  courseId: string
  title: string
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
  indexDocument: (document: PassageDocument, passages: readonly PassageContent[]) => Promise<void>
  // Results are ordered by decreasing relevance. An absent corpus returns [].
  search: (courseId: string, query: string, limit: number) => Promise<Passage[]>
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
  recordFailure: (document: PassageDocument, reason: string) => Promise<void>
}

// The only search capability handed to adaptive research: its course is bound
// by the server, so an action supplies a query, never a course.
export interface AuthorizedPassageSearch {
  search: (query: string, limit: number) => Promise<Passage[]>
}

export type Embed = (texts: readonly string[], kind: 'query' | 'passage') => Promise<number[][]>
