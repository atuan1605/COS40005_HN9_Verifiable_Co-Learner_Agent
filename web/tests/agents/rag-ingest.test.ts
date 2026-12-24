import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { createAuthorizedPassageSearch, createMemoryPassageSearch, ingestDocuments, type DocumentRecord } from '../../server/passage-search'

// A one-page PDF with a bookmark and text. The fixture is generated so the
// repository contains no supplementary documents.
function fixturePdf(withBookmark = true) {
  const content = 'BT /F1 20 Tf 40 730 Td (Loops) Tj /F1 12 Tf 0 -30 Td (A Python loop repeats a block.) Tj ET'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R' + (withBookmark ? ' /Outlines 6 0 R' : '') + ' >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Outlines /First 7 0 R /Last 7 0 R /Count 1 >>',
    '<< /Title (Loops) /Parent 6 0 R /Dest [3 0 R /Fit] >>',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((object, index) => {
    const offset = pdf.length
    pdf += (index + 1) + ' 0 obj\n' + object + '\nendobj\n'
    return String(offset).padStart(10, '0') + ' 00000 n \n'
  })
  const xref = pdf.length
  pdf += 'xref\n0 8\n0000000000 65535 f \n' + offsets.join('')
  pdf += 'trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n'
  return pdf
}

it('indexes PDF bookmarks and Markdown headings, replaces a document and records failures', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'rag-ingest-'))
  try {
    const docs = join(directory, 'documents')
    const manifestPath = join(directory, 'manifest.json')
    const courseId = 'python'
    await mkdir(docs)
    await Promise.all([
      writeFile(join(docs, 'guide.pdf'), fixturePdf()),
      writeFile(join(docs, 'notes.md'), '# Hướng dẫn\nMột biến lưu một giá trị.\n\nKiểu dữ liệu\n-------------\nSố nguyên là một kiểu.'),
      writeFile(manifestPath, JSON.stringify({
        documents: [
          { id: 'guide', courseId, title: 'Python Guide', authors: ['An'], file: 'guide.pdf', access: { studentVisible: true, moduleId: 'loops' } },
          { id: 'notes', courseId, title: 'Python Notes', authors: [], file: 'notes.md' },
          { id: 'missing', courseId, title: 'Missing document', authors: [], file: 'missing.txt' },
        ],
      })),
    ])
    const search = createMemoryPassageSearch()
    const records = new Map<string, DocumentRecord>()
    const options = {
      dataDirectory: directory,
      manifestPath,
      search,
      tokenizer: { encode: (text: string) => [...text].map(character => character.codePointAt(0)!) },
      writeRecord: async (record: DocumentRecord) => { records.set(record.id, record) },
    }
    const first = await ingestDocuments(options)
    expect(first.map(result => result.record.status)).toEqual(['ready', 'ready', 'failed'])
    expect(await search.search(courseId, 'repeats', 1)).toEqual([
      expect.objectContaining({ documentTitle: 'Python Guide', section: 'Loops', page: 1 }),
    ])
    expect(await search.search(courseId, 'biến', 1)).toEqual([
      expect.objectContaining({ documentTitle: 'Python Notes', section: 'Hướng dẫn', page: null }),
    ])
    expect(await search.search(courseId, 'nguyên', 1)).toEqual([
      expect.objectContaining({ section: 'Kiểu dữ liệu' }),
    ])
    expect(records.get('guide')).toMatchObject({ status: 'ready', authors: ['An'], passageCount: 1 })
    expect(records.get('guide')?.access).toEqual({ studentVisible: true, moduleId: 'loops' })
    const authorized = createAuthorizedPassageSearch(search, { courseId, moduleIds: ['loops'] })
    expect(await authorized.search('repeats', 1)).toHaveLength(1)
    expect(await authorized.search('biến', 1)).toEqual([])
    expect(records.get('missing')).toMatchObject({ status: 'failed', passageCount: 0 })

    await writeFile(join(docs, 'guide.pdf'), fixturePdf(false))
    await writeFile(join(docs, 'notes.md'), '# C#\n```python\nif ready:\n    print("loop")\n```\n---\n' + 'more details '.repeat(45))
    await ingestDocuments(options)
    expect(await search.search(courseId, 'biến', 1)).toEqual([])
    expect(await search.search(courseId, 'repeats', 1)).toEqual([
      expect.objectContaining({ documentTitle: 'Python Guide', section: 'Loops', page: 1 }),
    ])
    expect(await search.search(courseId, 'ready', 1)).toEqual([
      expect.objectContaining({ section: 'C#', text: expect.stringContaining('if ready:\n    print("loop")\n```\n---') }),
    ])
    expect(records.get('notes')).toMatchObject({ status: 'ready', passageCount: 2 })
    expect(records.size).toBe(3)

    await writeFile(join(docs, 'notes.md'), '')
    await ingestDocuments(options)
    expect(await search.search(courseId, 'ready', 1)).toEqual([])
    expect(records.get('notes')).toMatchObject({ status: 'failed', passageCount: 0 })

    const writingRecord = Promise.withResolvers<void>()
    const finishRecord = Promise.withResolvers<void>()
    const ingest = ingestDocuments({
      ...options,
      writeRecord: async () => {
        writingRecord.resolve()
        await finishRecord.promise
      },
    })
    try {
      await writingRecord.promise
      await expect(ingestDocuments(options)).rejects.toMatchObject({ code: 'ELOCKED' })
    }
    finally {
      finishRecord.resolve()
      await ingest
    }
  }
  finally {
    await rm(directory, { recursive: true, force: true })
  }
})
