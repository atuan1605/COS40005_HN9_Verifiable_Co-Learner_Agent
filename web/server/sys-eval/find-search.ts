// Find's search over documents held in memory, ranked by cosine similarity as the database
// function ranks them. Each question goes through the research operation the turn runs, so the
// rule-based rewrite is tried when the question itself finds nothing. No model rewrites here.
import type { Embed, Passage, PassageContent, PassageSearch } from '../passage-search'
import type { ExtraMaterial } from '../../shared/turn'

export interface FindDocument extends ExtraMaterial {
  passages: PassageContent[]
}

export const findCourseId = 'find-quality'

// The documents are embedded once, on the first search, and each query once.
export function createFindSearch(documents: () => Promise<FindDocument[]>, embed: Embed) {
  let indexed: Promise<{ passages: Omit<Passage, 'score'>[], vectors: number[][] }> | undefined
  const index = () => indexed ??= (async () => {
    const passages = (await documents()).flatMap(document => document.passages.map((passage, position) => ({
      ...passage, id: `${document.url}:${position}`, documentId: document.url, documentTitle: document.title, courseId: findCourseId,
    })))
    return { passages, vectors: await embed(passages.map(passage => passage.text)) }
  })()
  const queries = new Map<string, number[]>()
  const search: PassageSearch = {
    indexDocument: async () => {},
    async search(_course, query, limit) {
      const { passages, vectors } = await index()
      let vector = queries.get(query)
      if (!vector) {
        vector = (await embed([query]))[0]!
        queries.set(query, vector)
      }
      return passages
        .map((passage, position) => ({ ...passage, score: cosine(vector!, vectors[position]!) }))
        .sort((left, right) => right.score - left.score)
        .slice(0, limit)
    },
  }
  return { search, index }
}

// Both vectors are normalized, so their dot product is the cosine similarity.
function cosine(left: number[], right: number[]): number {
  return left.reduce((sum, value, index) => sum + value * right[index]!, 0)
}
