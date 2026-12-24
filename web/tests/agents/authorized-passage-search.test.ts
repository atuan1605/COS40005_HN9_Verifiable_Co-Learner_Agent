import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { connect } from '@lancedb/lancedb'
import { describe, expect, it } from 'vitest'
import { createAuthorizedPassageSearch, createLocalPassageSearch, createMemoryPassageSearch, type PassageSearch } from '../../server/passage-search'

const scope = { courseId: 'python', moduleIds: ['intro'] }
const content = (text: string) => [{ text, section: 'Notes', page: 1 }]

async function seed(store: PassageSearch) {
  const document = { courseId: 'python', title: 'Notes', authors: [] }
  await store.indexDocument({ ...document, id: 'locked', access: { studentVisible: true, moduleId: 'loops' } }, content('loop loop loop locked'))
  await store.indexDocument({ ...document, id: 'solution', access: { studentVisible: false, moduleId: 'intro' } }, content('loop loop solution'))
  await store.indexDocument({ ...document, id: 'unknown' }, content('loop unclassified'))
  await store.indexDocument({ ...document, id: 'other', courseId: 'other', access: { studentVisible: true, moduleId: 'intro' } }, content('loop another course'))
  await store.indexDocument({ ...document, id: 'visible', access: { studentVisible: true, moduleId: 'intro' } }, content('loop visible'))
}

describe.each(['memory', 'local'] as const)('authorized %s passage search', (adapter) => {
  it('filters access before top-k and keeps legacy search available', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'authorized-passages-'))
    try {
      const store = adapter === 'memory' ? createMemoryPassageSearch() : createLocalPassageSearch({ directory, embed: async texts => texts.map(() => [1, 0]) })
      await seed(store)
      const authorized = createAuthorizedPassageSearch(store, scope)
      const first = await authorized.search('loop', 1)
      expect(first).toHaveLength(1)
      expect(first[0]).toMatchObject({ documentId: 'visible', courseId: 'python', access: { studentVisible: true, moduleId: 'intro' } })
      const originalId = first[0]!.id
      expect(await createAuthorizedPassageSearch(store, { courseId: 'python', moduleIds: [] }).search('loop', 10)).toEqual([])
      expect(await store.search('python', 'loop', 10)).toHaveLength(4)
      await store.indexDocument({ id: 'visible', courseId: 'python', title: 'Updated', authors: [], access: { studentVisible: true, moduleId: 'intro' } }, content('loop updated'))
      expect((await authorized.search('loop', 1))[0]).toMatchObject({ id: originalId, text: 'loop updated' })
      await store.indexDocument({ id: 'visible', courseId: 'python', title: 'Updated', authors: [], access: { studentVisible: false, moduleId: 'intro' } }, content('loop now restricted'))
      expect(await authorized.search('loop', 10)).toEqual([])
      expect(await store.search('other', 'loop', 10)).toHaveLength(1)
    }
    finally { await rm(directory, { recursive: true, force: true }) }
  })
})

it('denies a legacy on-disk index until its passages are explicitly classified', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'legacy-passages-'))
  try {
    const database = await connect(join(directory, 'index'))
    const table = await database.createTable('passages', [{ id: 'legacy:0', documentKey: 'legacy', documentId: 'legacy', documentTitle: 'Legacy', courseId: 'python', text: 'loop old', section: 'Old', page: 1, vector: [1, 0] }])
    table.close()
    database.close()
    const store = createLocalPassageSearch({ directory, embed: async texts => texts.map(() => [1, 0]) })
    const authorized = createAuthorizedPassageSearch(store, scope)
    expect(await authorized.search('loop', 5)).toEqual([])
    expect(await store.search('python', 'loop', 5)).toHaveLength(1)
    await store.indexDocument({ id: 'new', courseId: 'python', title: 'New', authors: [], access: { studentVisible: true, moduleId: 'intro' } }, content('loop approved'))
    expect((await authorized.search('loop', 5)).map(row => row.documentId)).toEqual(['new'])
    expect(await store.search('python', 'loop', 5)).toHaveLength(2)
  }
  finally { await rm(directory, { recursive: true, force: true }) }
})

it('defends the bound scope even when an adapter ignores the access filter', async () => {
  const store = createMemoryPassageSearch()
  await seed(store)
  const ignoresAccess: PassageSearch = { ...store, search: (courseId, query, limit) => store.search(courseId, query, limit) }
  const mutableScope = { courseId: 'python', moduleIds: ['intro'] }
  const authorized = createAuthorizedPassageSearch(ignoresAccess, mutableScope)
  mutableScope.courseId = 'other'
  mutableScope.moduleIds.push('loops')
  expect((await authorized.search('loop', 20)).map(row => row.documentId)).toEqual(['visible'])
})
