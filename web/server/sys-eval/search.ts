// The search section: the labelled Find questions over the demo course's Extra Materials, and the
// checks of the `embed` function. It uses the deployed embedding model and no language model.
import { defaultResearchConfig, researchOperation } from '../agents'
import { createEdgeEmbed, readSections, splitPassages, type Embed } from '../passage-search'
import { embedChecks, type FunctionAccess } from './embed-checks'
import { errorReason } from './error-reason'
import { findQuestions, type FindQuestion } from './find-questions'
import { createFindSearch, findCourseId, type FindDocument } from './find-search'

// The model the `embed` function runs (supabase/functions/embed).
export const embeddingModelName = 'gte-small'

// The files the questions are labelled over, as the demo course spec lists them.
export const findDocumentFiles = [
  { title: 'How to install Python', url: '/extra-materials/how-to-install-python.pdf' },
  { title: 'History of Python', url: '/extra-materials/history-of-python.pdf' },
  { title: 'Python loops guide', url: '/extra-materials/python-loops-guide.pdf' },
  { title: 'Learning to program: common novice mistakes', url: '/extra-materials/common-novice-mistakes.pdf' },
]

// Reads and splits the files, by the name each has under /extra-materials/.
export async function readFindDocuments(readBundled: (name: string) => Promise<Uint8Array | null>): Promise<FindDocument[]> {
  const documents: FindDocument[] = []
  for (const file of findDocumentFiles) {
    const bytes = await readBundled(file.url.slice(file.url.lastIndexOf('/') + 1))
    if (!bytes) throw new Error(`An Extra Materials file is missing: ${file.title}`)
    const sections = await readSections(bytes, file.title)
    documents.push({ ...file, passages: sections.flatMap(splitPassages) })
  }
  return documents
}

export interface SearchSetup extends FunctionAccess {
  documents: () => Promise<FindDocument[]>
}

export function findQuestionId({ question }: FindQuestion): string {
  return `find-${question.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`
}

export interface SearchOutcome {
  passed: boolean
  actual: string
  reason: string
}

// One run's search: the documents are read and embedded once, on the first question that needs them.
export function createSearchRun(setup: SearchSetup) {
  let documents: Promise<FindDocument[]> | undefined
  const read = () => documents ??= setup.documents()
  const embed = createEdgeEmbed(setup)
  const find = createFindSearch(read, embed)

  return {
    async question(entry: FindQuestion): Promise<SearchOutcome> {
      // The research operation reports a failed search as finding nothing, so it is kept here.
      let failure: unknown
      const search = {
        ...find.search,
        async search(...args: Parameters<typeof find.search.search>) {
          try {
            return await find.search.search(...args)
          }
          catch (error) {
            failure = error
            throw error
          }
        },
      }
      const { passages } = await researchOperation({ courseId: findCourseId, moduleName: '' }, entry.question, [], search, defaultResearchConfig)
        .catch((error: unknown) => { throw failure ?? error })
      if (failure) throw failure
      const files = [...new Set(passages.map(passage => passage.documentId.slice(passage.documentId.lastIndexOf('/') + 1)))]
      const passed = entry.files.length
        ? passages.some(passage => entry.files.includes(passage.documentId))
        : !passages.length
      const actual = files.length ? `Found ${passages.length} passage(s) in ${files.join(', ')}.` : 'Found nothing.'
      const reason = entry.files.length
        ? passed ? 'The expected file is among the passages handed on.' : 'The expected file is not among the passages handed on.'
        : passed ? 'Nothing was found, as no file covers the question.' : 'Something was found though no file covers the question.'
      return { passed, actual, reason }
    },

    // A check reports a failure itself. A request that never got an answer is an outage, not a failure.
    async check(id: string): Promise<SearchOutcome> {
      const item = embedChecks.find(entry => entry.id === id)!
      let outage: unknown
      const send: typeof fetch = async (...args) => {
        try {
          return await (setup.fetch ?? fetch)(...args)
        }
        catch (error) {
          outage = error
          throw error
        }
      }
      const watched: Embed = createEdgeEmbed({ ...setup, fetch: send })
      const result = await item.run(watched, { ...setup, fetch: send })
      if (outage) throw outage
      return { passed: result.passed, actual: errorReason(result.detail), reason: result.passed ? 'The check passed.' : 'The check failed.' }
    },
  }
}

export { findQuestions, embedChecks }
