import { mkdir, readFile, realpath } from 'node:fs/promises'
import { extname, isAbsolute, relative, resolve, sep } from 'node:path'
import { lock } from 'proper-lockfile'
import { z } from 'zod'
import { createLocalPassageSearch, ragDirectory } from './local'
import { documentKey } from './passages'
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
    access: z.object({ moduleId: nonEmpty, studentVisible: z.boolean() }).strict().optional(),
    file: nonEmpty,
  })).min(1),
})

export type DocumentRecord = SupplementaryDocument & (
  { status: 'ready', passageCount: number } | { status: 'failed', passageCount: 0 }
)

interface IngestOptions {
  manifestPath: string
  documentsDirectory?: string
  dataDirectory?: string
  writeRecord: (record: DocumentRecord) => Promise<void>
  search?: PassageSearch
  tokenizer?: PassageTokenizer
}

export async function ingestDocuments(options: IngestOptions) {
  const directory = options.dataDirectory ?? ragDirectory()
  await mkdir(directory, { recursive: true })
  // Keep the local index commit and the matching metadata write in the same
  // order across CLI processes using this corpus.
  const release = await lock(directory, { lockfilePath: resolve(directory, '.ingest.lock') })
  try {
    return await ingestManifest(options, directory)
  }
  finally {
    await release()
  }
}

async function ingestManifest(options: IngestOptions, directory: string) {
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
      if (passages.length === 0) throw new Error('The document contains no passages.')
      await search.indexDocument(document, passages)
      record = { ...document, status: 'ready', passageCount: passages.length }
    }
    catch (error) {
      record = { ...document, status: 'failed', passageCount: 0 }
      failure = error instanceof Error ? error.message : String(error)
      try {
        await search.indexDocument(document, [])
      }
      catch (cleanupError) {
        const cause = cleanupError instanceof Error ? cleanupError.message : String(cleanupError)
        results.push({ record, error: failure + '. Could not clear the prior index: ' + cause })
        continue
      }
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
  const text = Array.from(section.text.trimEnd())
  const slice = (start: number, end: number) => text.slice(start, end).join('')
  const count = (start: number, end: number) => tokenizer.encode(slice(start, end)).length
  const passages: PassageContent[] = []
  let start = 0
  while (start < text.length) {
    // Bound the tokenizer input for long sections. Work on the original text
    // so whitespace and code indentation survive passage extraction.
    let end = Math.min(text.length, start + 6000)
    if (count(start, end) > 500) {
      end = lastMatching(start + 1, end, candidate => count(start, candidate) <= 500)
    }
    if (end < text.length) {
      for (let boundary = end; boundary > Math.max(start + 1, end - 60); boundary--) {
        if (/\s/.test(text[boundary - 1]!)) {
          end = boundary
          break
        }
      }
    }
    const passage = slice(start, end).trimEnd()
    if (passage.trim()) passages.push({ ...section, text: passage })
    if (end >= text.length) break
    start = Math.min(end, lastMatching(start + 1, end, candidate => count(candidate, end) > 50) + 1)
  }
  return passages
}

function lastMatching(low: number, high: number, matches: (value: number) => boolean): number {
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (matches(middle)) low = middle
    else high = middle - 1
  }
  return low
}
