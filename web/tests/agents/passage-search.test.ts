import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { createLocalPassageSearch } from '../../server/passage-search'

it('replaces a document atomically and searches only the requested course', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'passage-search-'))
  try {
    const config = {
      directory,
      embed: async (texts: readonly string[]) => texts.map(text => text.includes('loop') ? [1, 0] : [0, 1]),
    }
    const store = createLocalPassageSearch(config)
    const document = { id: 'guide', courseId: 'python', title: 'Python Guide', authors: [] }
    await store.indexDocument(document, [
      { text: 'A loop repeats work.', section: 'Iteration', page: 1 },
      { text: 'Use addition.', section: 'Arithmetic', page: 2 },
    ])
    await store.indexDocument({ ...document, courseId: 'another' }, [
      { text: 'Another loop', section: 'Other', page: 1 },
    ])
    await store.indexDocument(document, [
      { text: 'A loop repeats a block.', section: 'Iteration', page: 3 },
    ])
    const reader = createLocalPassageSearch(config)
    expect(await reader.search('python', 'loop', 5)).toEqual([
      expect.objectContaining({ documentId: 'guide', documentTitle: 'Python Guide', section: 'Iteration', page: 3, text: 'A loop repeats a block.', score: expect.any(Number) }),
    ])
    expect(await reader.search('another', 'loop', 2)).toHaveLength(1)
    await store.indexDocument(document, [])
    expect(await reader.search('python', 'loop', 5)).toEqual([])
    expect(await reader.search('another', 'loop', 2)).toHaveLength(1)
  }
  finally {
    await rm(directory, { recursive: true, force: true })
  }
})
