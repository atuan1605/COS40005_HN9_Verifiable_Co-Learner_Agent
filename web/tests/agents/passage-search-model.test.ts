import { existsSync } from 'node:fs'
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { createLocalPassageSearch, ingestDocuments, ragDirectory, type DocumentRecord } from '../../server/passage-search'

// The default suite is offline. Run with RAG_TEST_REAL_MODEL=1 to check the
// downloaded model, including that the serving adapter reuses its local cache.
it.runIf(process.env.RAG_TEST_REAL_MODEL === '1')('retrieves English and Vietnamese passages with multilingual-e5-small', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'passage-model-'))
  try {
    const models = join(ragDirectory(), 'models')
    if (existsSync(models)) await cp(models, join(directory, 'models'), { recursive: true })
    const documentsDirectory = join(directory, 'documents')
    const manifestPath = join(directory, 'manifest.json')
    await mkdir(documentsDirectory)
    const inputs = [
      { id: 'loops', title: 'Loops', text: 'A for loop repeats a block once for every element in an iterable.' },
      { id: 'math', title: 'Cộng hai số', text: 'Phép cộng tính tổng của hai số. Toán tử dấu cộng được dùng để cộng.' },
      { id: 'files', title: 'Files', text: 'Opening a file in read-only mode lets the program read its contents.' },
    ]
    await Promise.all(inputs.map(input => writeFile(join(documentsDirectory, input.id + '.txt'), input.text)))
    await writeFile(manifestPath, JSON.stringify({
      documents: inputs.map(({ id, title }) => ({ id, title, courseId: 'language-test', authors: [], file: id + '.txt' })),
    }))
    // Point this test at an isolated corpus, with a model cached by ingest itself.
    const records: DocumentRecord[] = []
    const results = await ingestDocuments({
      manifestPath, documentsDirectory, dataDirectory: directory,
      writeRecord: async (record) => { records.push(record) },
    })
    expect(results.every(result => !result.error)).toBe(true)
    expect(records.map(record => record.status)).toEqual(['ready', 'ready', 'ready'])
    const search = createLocalPassageSearch({ directory })
    expect((await search.search('language-test', 'iteration over items in a list', 1))[0]?.documentId).toBe('loops')
    expect((await search.search('language-test', 'làm sao tính tổng hai số?', 1))[0]?.documentId).toBe('math')
  }
  finally {
    await rm(directory, { recursive: true, force: true })
  }
}, 180_000)
