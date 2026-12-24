import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { handleCourseSpec, handleExtraMaterials } from '../../server/lecturer/handle-lecturer'
import { createMemoryPassageSearch, createExtraMaterialReader } from '../../server/passage-search'
import { pythonCourseSpec, type CourseSpec } from '../../server/course'
import { createMemoryLecturerStore } from '../../server/storage/lecturer-store'

const lecturer = { email: 'lecturer@example.com', lecturerEmails: 'lecturer@example.com' }
const install = { title: 'How to install Python', url: '/extra-materials/how-to-install-python.pdf' }
const history = { title: 'History of Python', url: '/extra-materials/history-of-python.pdf' }
const blank = { title: 'Scanned notes', url: '/extra-materials/scan.pdf' }
const missing = { title: 'Gone', url: '/extra-materials/gone.pdf' }
// One page with nothing written on it, as a scan reads.
const blankPdf = new TextEncoder().encode('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF')

function setUp() {
  const store = createMemoryLecturerStore([{
    ownerEmail: lecturer.email, id: 'intro_python', title: 'Python', enrolledCount: 0, masteryThreshold: 0.9, history: [], students: [],
    spec: pythonCourseSpec,
  }])
  const index = createMemoryPassageSearch()
  // What the server can read; a test adds or removes a file to break or mend it.
  const files = new Map<string, Uint8Array | 'bundled'>([[install.url, 'bundled'], [history.url, 'bundled'], [blank.url, blankPdf]])
  const reads: string[] = []
  const deferred: (() => Promise<void>)[] = []
  const materials = {
    index,
    async readFile(url: string) {
      reads.push(url)
      const file = files.get(url)
      if (!file) throw new Error('ENOENT: /var/task/secret/path')
      return file === 'bundled' ? new Uint8Array(await readFile(new URL(`../../public${url}`, import.meta.url))) : file
    },
    defer(work: () => Promise<void>) {
      deferred.push(work)
    },
  }
  const settle = async () => {
    for (const work of deferred.splice(0)) await work()
  }
  const publish = async (extraMaterials: readonly { title: string, url: string }[]) => {
    const spec: CourseSpec = { ...pythonCourseSpec, extraMaterials }
    await handleCourseSpec({ ...lecturer, store, action: 'save', json: JSON.stringify(spec) })
    await handleCourseSpec({ ...lecturer, store, materials, action: 'publish', courseId: 'intro_python' })
  }
  const status = async (retry?: unknown) => (await handleExtraMaterials({ ...lecturer, store, materials, courseId: 'intro_python', ...(retry === undefined ? {} : { retry }) })).files
  const found = async (query: string) => [...new Set((await index.search('intro_python', query, 100)).map(passage => passage.documentId))]
  return { store, index, files, reads, materials, settle, publish, status, found }
}

describe('publishing the Extra Materials', () => {
  it('leaves new files not searchable until the work after the reply has indexed them', async () => {
    const { publish, settle, status, found } = setUp()
    await publish([install, history])
    expect(await status()).toEqual([
      { url: install.url, status: 'pending', error: null },
      { url: history.url, status: 'pending', error: null },
    ])

    await settle()

    expect(await status()).toEqual([
      { url: install.url, status: 'ready', error: null },
      { url: history.url, status: 'ready', error: null },
    ])
    expect((await found('python')).sort()).toEqual([history.url, install.url])
  })

  it('skips a file already indexed and clears one removed from the course', async () => {
    const { publish, settle, reads, found } = setUp()
    await publish([install, history])
    await settle()
    reads.length = 0

    await publish([history])
    await settle()

    expect(reads).toEqual([])
    expect(await found('python')).toEqual([history.url])
  })

  it('publishes even when files cannot be indexed, and says why in plain words', async () => {
    const { publish, settle, status, found, store } = setUp()
    await publish([blank, missing, install])
    await settle()

    expect((await store.exportSpec(lecturer.email, 'intro_python'))!.extraMaterials).toHaveLength(3)
    expect(await status()).toEqual([
      { url: blank.url, status: 'failed', error: 'No text was found, as in a scanned PDF. Upload a text version.' },
      { url: missing.url, status: 'failed', error: 'Something went wrong while preparing this file.' },
      { url: install.url, status: 'ready', error: null },
    ])
    expect(await found('python')).toEqual([install.url])
  })

  it('tries a failed file again at the next publish', async () => {
    const { publish, settle, status, files } = setUp()
    await publish([missing])
    await settle()
    files.set(missing.url, files.get(blank.url)!)

    await publish([missing])
    expect(await status()).toEqual([{ url: missing.url, status: 'pending', error: null }])
    await settle()

    expect((await status())[0]!.error).toContain('scanned PDF')
  })

  it('publishes when the index cannot be reached', async () => {
    const { store, materials } = setUp()
    const broken = async () => { throw new Error('down') }
    await handleCourseSpec({ ...lecturer, store, action: 'save', json: JSON.stringify({ ...pythonCourseSpec, extraMaterials: [install] }) })
    await handleCourseSpec({
      ...lecturer, store, action: 'publish', courseId: 'intro_python',
      materials: { ...materials, index: { ...materials.index, files: broken } },
    })

    expect((await store.exportSpec(lecturer.email, 'intro_python'))!.extraMaterials).toEqual([install])
  })

  it('leaves a draft out of search', async () => {
    const { store, materials, settle, found } = setUp()
    await handleCourseSpec({ ...lecturer, store, materials, action: 'save', json: JSON.stringify({ ...pythonCourseSpec, extraMaterials: [install] }) })
    await settle()

    expect(await found('python')).toEqual([])
  })
})

describe('retrying a file', () => {
  it('indexes the failed file again', async () => {
    const { publish, settle, status, files, found } = setUp()
    await publish([missing])
    await settle()
    files.set(missing.url, new Uint8Array(await readFile(new URL(`../../public${install.url}`, import.meta.url))))

    expect(await status(missing.url)).toEqual([{ url: missing.url, status: 'pending', error: null }])
    await settle()

    expect(await status()).toEqual([{ url: missing.url, status: 'ready', error: null }])
    expect(await found('python')).toEqual([missing.url])
  })

  it('refuses a file that is not published', async () => {
    const { publish, status, reads } = setUp()
    await publish([install])
    await expect(status('https://elsewhere.example/file.pdf')).rejects.toMatchObject({ statusCode: 404 })
    expect(reads).toEqual([])
  })

  it('is for the course\'s lecturer only', async () => {
    const { store, materials } = setUp()
    await expect(handleExtraMaterials({ ...lecturer, email: 'an@example.com', store, materials, courseId: 'intro_python' })).rejects.toMatchObject({ statusCode: 403 })
  })
})

describe('reading a published file', () => {
  const requested: string[] = []
  const reader = createExtraMaterialReader({
    supabaseUrl: 'https://project.supabase.co',
    readBundled: async name => new TextEncoder().encode(name),
    fetch: async (input) => {
      requested.push(String(input))
      return new Response('stored')
    },
  })

  it('reads a file of the app and one in the project\'s own bucket', async () => {
    expect(new TextDecoder().decode(await reader('/extra-materials/a%20b.pdf'))).toBe('a b.pdf')
    expect(new TextDecoder().decode(await reader('https://project.supabase.co/storage/v1/object/public/course-images/intro_python/x.pdf'))).toBe('stored')
    expect(requested).toHaveLength(1)
  })

  it.each([
    'https://elsewhere.example/a.pdf',
    'http://169.254.169.254/latest/meta-data/',
    '//elsewhere.example/extra-materials/a.pdf',
    '/extra-materials/../server/secret.pdf',
    '/extra-materials/%2e%2e%2fsecret.pdf',
    '/course-images/first-program.png',
    'https://project.supabase.co/storage/v1/object/public/student-files/x.pdf',
    'https://project.supabase.co/storage/v1/object/public/course-images/..%2f..%2fx.pdf',
    'https://project.supabase.co.elsewhere.example/storage/v1/object/public/course-images/x.pdf',
    'extra-materials/a.pdf',
    'file:///etc/passwd',
  ])('refuses %s', async (url) => {
    requested.length = 0
    await expect(reader(url)).rejects.toThrow('address')
    expect(requested).toEqual([])
  })
})
