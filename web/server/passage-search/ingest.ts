import { readFile, realpath } from 'node:fs/promises'
import { extname, isAbsolute, relative, resolve, sep } from 'node:path'
import { z } from 'zod'
import { createLocalPassageSearch, documentKey, ragDirectory } from './local'
import { loadE5, type PassageTokenizer } from './model'
import { readSections } from './read-sections'
import type { PassageContent, PassageSearch, SupplementaryDocument } from './types'

const nonEmpty = z.string().trim().min(1)
const manifestSchema = z.object({
  documents: z.array(z.object({
    id: nonEmpty,
    courseId: nonEmpty,
    title: nonEmpty,
    authors: z.array(nonEmpty),
    file: nonEmpty,
  })).min(1),
})

export type DocumentRecord = SupplementaryDocument & (
  { status: 'ready', passageCount: number } | { status: 'failed', passageCount: 0 }
)

export async function ingestDocuments(options: {
  manifestPath: string
  documentsDirectory?: string
  dataDirectory?: string
  writeRecord: (record: DocumentRecord) => Promise<void>
  search?: PassageSearch
  tokenizer?: PassageTokenizer
}) {
  const directory = options.dataDirectory ?? ragDirectory()
  const manifest = manifestSchema.parse(JSON.parse(await readFile(options.manifestPath, 'utf8')))
  const keys = new Set(manifest.documents.map(documentKey))
  if (keys.size !== manifest.documents.length) throw new Error('The manifest repeats a document id in the same course.')
  const documentsDirectory = resolve(options.documentsDirectory ?? resolve(directory, 'documents'))
  const search = options.search ?? createLocalPassageSearch({
    directory,
    embed: async (texts, kind) => (await loadE5(directory, true)).embed(texts, kind),
  })

  const results: { record: DocumentRecord, error?: string }[] = []
  for (const { file, ...document } of manifest.documents) {
    let record: DocumentRecord
    let failure: string | undefined
    try {
      const path = await documentPath(documentsDirectory, file)
      const sections = await readSections(path, extname(path).toLowerCase(), document.title)
      const tokenizer = options.tokenizer ?? (await loadE5(directory, true)).tokenizer
      const passages = sections.flatMap(section => splitPassages(section, tokenizer))
      await search.indexDocument(document, passages)
      record = { ...document, status: 'ready', passageCount: passages.length }
    }
    catch (error) {
      record = { ...document, status: 'failed', passageCount: 0 }
      failure = error instanceof Error ? error.message : String(error)
    }
    try {
      await options.writeRecord(record)
    }
    catch (error) {
      // Continue with the rest of the manifest. A retry replaces any indexed rows.
      const cause = error instanceof Error ? error.message : String(error)
      failure = failure ? failure + '. Could not record the result: ' + cause : 'Could not record the result: ' + cause
    }
    results.push({ record, ...(failure === undefined ? {} : { error: failure }) })
  }
  return results
}

async function documentPath(directory: string, file: string): Promise<string> {
  const root = await realpath(directory)
  const path = await realpath(resolve(root, file))
  const fromRoot = relative(root, path)
  if (isAbsolute(file) || !fromRoot || fromRoot === '..' || fromRoot.startsWith('..' + sep) || isAbsolute(fromRoot)) {
    throw new Error('The document file must be inside the documents folder.')
  }
  return path
}

function splitPassages(section: PassageContent, tokenizer: PassageTokenizer): PassageContent[] {
  const text = section.text.trim()
  if (!text) return []
  const tokens = tokenizer.encode(text)
  if (tokens.length <= 500) return [{ ...section, text }]

  const passages: PassageContent[] = []
  for (let start = 0; start < tokens.length; start += 450) {
    const end = start + 500
    const passage = tokenizer.decode(tokens.slice(start, end)).trim()
    if (passage) passages.push({ ...section, text: passage })
    if (end >= tokens.length) break
  }
  return passages
}
