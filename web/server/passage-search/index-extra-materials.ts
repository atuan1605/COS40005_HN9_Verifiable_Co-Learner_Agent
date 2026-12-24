import { readSections } from './read-sections'
import { splitPassages } from './split'
import type { ExtraMaterialIndex } from './types'

// Makes the Extra Materials of a published course spec searchable. A document's id is the file's
// url. Nothing here throws for one bad file: the reason is recorded on the file.

export type ReadExtraMaterial = (url: string) => Promise<Uint8Array>

// Its message is what the lecturer is shown, so it says nothing about the server.
export class ExtraMaterialError extends Error {}

interface ExtraMaterialFile {
  url: string
  title: string
}

const document = (courseId: string, file: ExtraMaterialFile) => ({ id: file.url, courseId, title: file.title, authors: [] })

// Drops the passages of files no longer listed and the records of files that failed, so each reads
// as not yet indexed. Answers the listed files still to index.
export async function prepareExtraMaterials({ courseId, files, index }: {
  courseId: string
  files: readonly ExtraMaterialFile[]
  index: ExtraMaterialIndex
}): Promise<ExtraMaterialFile[]> {
  const listed = new Map(files.map(file => [file.url, file]))
  const ready = new Set<string>()
  for (const record of await index.files(courseId)) {
    if (record.status === 'ready' && listed.has(record.url)) ready.add(record.url)
    else await index.indexDocument(document(courseId, record), [])
  }
  return [...listed.values()].filter(file => !ready.has(file.url))
}

// Indexes one file. Answers why it could not be, or null once it is searchable.
export async function indexExtraMaterial({ courseId, file, index, readFile }: {
  courseId: string
  file: ExtraMaterialFile
  index: ExtraMaterialIndex
  readFile: ReadExtraMaterial
}): Promise<string | null> {
  try {
    const bytes = await readFile(file.url)
    if (new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') throw new ExtraMaterialError('Only PDF files can be searched.')
    const sections = await readSections(bytes, '.pdf', file.title).catch(() => {
      throw new ExtraMaterialError('The PDF couldn\'t be read. It may be damaged or password-protected.')
    })
    // Postgres refuses the null character some PDFs carry.
    const passages = sections.flatMap(section => splitPassages({ ...section, text: section.text.replaceAll('\0', '') }))
    if (!passages.length) throw new ExtraMaterialError('No text was found, as in a scanned PDF. Upload a text version.')
    await index.indexDocument(document(courseId, file), passages)
    return null
  }
  catch (error) {
    console.error(`Could not index an Extra Materials file of ${courseId}:`, error instanceof Error ? error.message : error)
    const reason = error instanceof ExtraMaterialError ? error.message : 'Something went wrong while preparing this file.'
    await index.recordFailure(document(courseId, file), reason)
    return reason
  }
}

// Every new or failed file, one at a time.
export async function indexExtraMaterials(options: {
  courseId: string
  files: readonly ExtraMaterialFile[]
  index: ExtraMaterialIndex
  readFile: ReadExtraMaterial
}) {
  const results: { file: ExtraMaterialFile, error: string | null }[] = []
  for (const file of await prepareExtraMaterials(options)) {
    results.push({ file, error: await indexExtraMaterial({ ...options, file }) })
  }
  return results
}
