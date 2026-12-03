import { access, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Connection, Table } from '@lancedb/lancedb'
import type { Embed, Passage, PassageAccessScope, PassageSearch } from './types'
import { loadE5 } from './model'
import { documentKey, identifyPassages } from './passages'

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

const sqlString = (value: string) => "'" + value.replaceAll("'", "''") + "'"

async function accessColumns(table: Table): Promise<boolean> {
  const names = new Set((await table.schema()).fields.map(field => field.name))
  return names.has('accessModuleId') && names.has('studentVisible')
}

function accessFilter(scope: PassageAccessScope): string {
  return 'studentVisible = true AND accessModuleId IN (' + scope.moduleIds.map(sqlString).join(', ') + ')'
}

async function useTable<T>(index: string, open: (database: Connection) => Promise<Table>, run: (table: Table) => Promise<T>): Promise<T> {
  const { connect } = await import('@lancedb/lancedb')
  const database = await connect(index)
  let table: Table | undefined
  try {
    table = await open(database)
    return await run(table)
  }
  finally {
    table?.close()
    database.close()
  }
}

export function createLocalPassageSearch(options: { directory?: string, embed?: Embed } = {}): PassageSearch {
  const directory = options.directory ?? ragDirectory()
  const index = resolve(directory, 'index')
  const embed: Embed = options.embed ?? (async (texts, kind) => (await loadE5(directory, false)).embed(texts, kind))
  return {
    async indexDocument(document, passages) {
      const key = documentKey(document)
      const matches = 'documentKey = ' + sqlString(key)
      if (passages.length === 0) {
        if (await hasLocalCorpus(directory)) {
          await useTable(index, database => database.openTable(tableName), table => table.delete(matches))
        }
        return
      }

      const identified = identifyPassages(document, passages)
      const rows: (Omit<typeof identified[number], 'access' | 'page'> & {
        documentKey: string, page: number, vector: number[], accessModuleId: string, studentVisible: boolean
      })[] = []
      for (let offset = 0; offset < identified.length; offset += 16) {
        const batch = identified.slice(offset, offset + 16)
        const vectors = await embed(batch.map(passage => passage.text), 'passage')
        for (const [position, passage] of batch.entries()) {
          const vector = vectors[position]
          if (!vector?.length || vector.some(value => !Number.isFinite(value))) throw new Error('The embedding model returned an invalid vector.')
          const { access, ...content } = passage
          rows.push({
            ...content, documentKey: key, page: passage.page ?? 0, vector,
            accessModuleId: access?.moduleId ?? '', studentVisible: access?.studentVisible === true,
          })
        }
      }
      await mkdir(index, { recursive: true })
      // A single LanceDB transaction replaces this document and keeps all others.
      await useTable(index, async database => await hasLocalCorpus(directory)
        ? database.openTable(tableName)
        : database.createTable(tableName, rows), async (table) => {
        const names = new Set((await table.schema()).fields.map(field => field.name))
        const missing = [
          { name: 'accessModuleId', valueSql: "''" },
          { name: 'studentVisible', valueSql: 'false' },
        ].filter(column => !names.has(column.name))
        // Additive local-index evolution: legacy rows are unclassified, never
        // implicitly public. Ingest's existing directory lock serializes writes.
        if (missing.length) await table.addColumns(missing)
        await table.mergeInsert('id')
          .whenMatchedUpdateAll()
          .whenNotMatchedInsertAll()
          .whenNotMatchedBySourceDelete({ where: matches })
          .execute(rows)
      })
    },
    async search(courseId, query, limit, access) {
      if (!Number.isSafeInteger(limit) || limit <= 0 || !query.trim() || !(await hasLocalCorpus(directory))) return []
      return useTable(index, database => database.openTable(tableName), async (table) => {
        const classified = await accessColumns(table)
        if (access && (access.courseId !== courseId || !access.moduleIds.length || !classified)) return []
        const filter = 'courseId = ' + sqlString(courseId) + (access ? ' AND ' + accessFilter(access) : '')
        if (await table.countRows(filter) === 0) return []
        const [vector] = await embed([query], 'query')
        if (!vector?.length) throw new Error('The embedding model returned no query vector.')
        const rows = await table.vectorSearch(vector)
          .distanceType('cosine').where(filter).limit(limit)
          .select(['id', 'documentId', 'documentTitle', 'courseId', 'text', 'section', 'page', '_distance',
            ...(classified ? ['accessModuleId', 'studentVisible'] : [])]).toArray()
        return rows.map((row): Passage => ({
          id: row.id,
          documentId: row.documentId,
          documentTitle: row.documentTitle,
          courseId: row.courseId,
          text: row.text,
          section: row.section,
          page: Number(row.page) || null,
          score: 1 - row._distance,
          ...(row.accessModuleId ? { access: { moduleId: row.accessModuleId, studentVisible: row.studentVisible === true } } : {}),
        }))
      })
    },
  }
}
