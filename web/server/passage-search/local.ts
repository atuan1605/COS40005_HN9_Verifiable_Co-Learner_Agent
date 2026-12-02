import { createHash } from 'node:crypto'
import { access, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Embed, Passage, PassageSearch, SupplementaryDocument } from './types'
import { loadE5 } from './model'

const tableName = 'passages'

export function ragDirectory() {
  return resolve(process.env.RAG_DATA_DIR || '.rag')
}

export async function hasLocalCorpus(directory = ragDirectory()): Promise<boolean> {
  try {
    await access(resolve(directory, 'index', tableName + '.lance'))
    return true
  }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

export function documentKey(document: Pick<SupplementaryDocument, 'courseId' | 'id'>): string {
  return createHash('sha256').update(JSON.stringify([document.courseId, document.id])).digest('hex')
}

const sqlString = (value: string) => "'" + value.replaceAll("'", "''") + "'"

export function createLocalPassageSearch(options: { directory?: string, embed?: Embed } = {}): PassageSearch {
  const directory = options.directory ?? ragDirectory()
  const index = resolve(directory, 'index')
  const embed: Embed = options.embed ?? (async (texts, kind) => (await loadE5(directory, false)).embed(texts, kind))
  return {
    async indexDocument(document, passages) {
      if (passages.length === 0) throw new Error('The document contains no passages.')
      const key = documentKey(document)
      const rows = []
      for (let offset = 0; offset < passages.length; offset += 16) {
        const batch = passages.slice(offset, offset + 16)
        const vectors = await embed(batch.map(passage => passage.text), 'passage')
        for (const [position, passage] of batch.entries()) {
          const vector = vectors[position]
          if (!vector?.length || vector.some(value => !Number.isFinite(value))) throw new Error('The embedding model returned an invalid vector.')
          rows.push({
            ...passage,
            id: key + ':' + (offset + position),
            documentKey: key,
            documentId: document.id,
            documentTitle: document.title,
            courseId: document.courseId,
            page: passage.page ?? 0,
            vector,
          })
        }
      }
      await mkdir(index, { recursive: true })
      const { connect } = await import('@lancedb/lancedb')
      const database = await connect(index)
      const table = await database.createTable(tableName, rows, { existOk: true })
      try {
        // A single LanceDB transaction replaces this document and keeps all others.
        await table.mergeInsert('id')
          .whenMatchedUpdateAll()
          .whenNotMatchedInsertAll()
          .whenNotMatchedBySourceDelete({ where: 'documentKey = ' + sqlString(key) })
          .execute(rows)
      }
      finally {
        table.close()
        database.close()
      }
    },
    async search(courseId, query, limit) {
      if (!Number.isSafeInteger(limit) || limit <= 0 || !query.trim() || !(await hasLocalCorpus(directory))) return []
      const { connect } = await import('@lancedb/lancedb')
      const database = await connect(index)
      const table = await database.openTable(tableName)
      try {
        const filter = 'courseId = ' + sqlString(courseId)
        if (await table.countRows(filter) === 0) return []
        const [vector] = await embed([query], 'query')
        if (!vector?.length) throw new Error('The embedding model returned no query vector.')
        const rows = await table.vectorSearch(vector)
          .distanceType('cosine').where(filter).limit(limit)
          .select(['id', 'documentId', 'documentTitle', 'courseId', 'text', 'section', 'page', '_distance']).toArray()
        return rows.map((row): Passage => ({
          id: row.id,
          documentId: row.documentId,
          documentTitle: row.documentTitle,
          courseId: row.courseId,
          text: row.text,
          section: row.section,
          page: Number(row.page) || null,
          score: 1 - row._distance,
        }))
      }
      finally {
        table.close()
        database.close()
      }
    },
  }
}
