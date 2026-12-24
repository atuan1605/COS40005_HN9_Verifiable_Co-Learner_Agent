import type { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { createSupabasePassageSearch } from '../../server/passage-search'
import { emptyDatabase } from '../support/database'

// The index migration on the one table it reads.
async function database(): Promise<PGlite> {
  const db = emptyDatabase()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create table public.courses (id text primary key, spec jsonb not null);
    insert into public.courses values ('intro_python', '{"extraMaterials": [{"title": "Loops", "url": "/loops.pdf"}]}');
  `)
  await db.exec(await readFile(new URL('../../../supabase/migrations/20261225100000_extra_material_passages.sql', import.meta.url), 'utf8'))
  return db
}

// Stands in for Supabase's Data API: the two requests the adapter makes, run on the database.
function dataApi(db: PGlite): typeof fetch {
  return async (input, init) => {
    const url = new URL(String(input))
    const name = url.pathname.split('/').at(-1)!
    if (url.pathname.includes('/rpc/')) {
      const args = Object.entries(JSON.parse(init!.body as string) as Record<string, unknown>)
      const result = await db.query(
        `select * from public.${name}(${args.map(([key], index) => `${key} => $${index + 1}`).join(', ')})`,
        args.map(([, value]) => typeof value === 'object' ? JSON.stringify(value) : value))
      return Response.json(result.rows)
    }
    if (init!.method === 'GET') {
      const result = await db.query(
        `select ${url.searchParams.get('select')} from public.${name} where course_id = $1`,
        [url.searchParams.get('course_id')!.slice('eq.'.length)])
      return Response.json(result.rows)
    }
    if (init!.method === 'POST') {
      const row = Object.entries(JSON.parse(init!.body as string) as Record<string, unknown>)
      await db.query(
        `insert into public.${name} (${row.map(([column]) => column).join(', ')}) values (${row.map((_, index) => `$${index + 1}`).join(', ')})`,
        row.map(([, value]) => value))
      return new Response(null, { status: 201 })
    }
    expect(init!.method).toBe('DELETE')
    const filters = [...url.searchParams]
    await db.query(
      `delete from public.${name} where ${filters.map(([column], index) => `${column} = $${index + 1}`).join(' and ')}`,
      filters.map(([, value]) => value.slice('eq.'.length)))
    return new Response(null, { status: 204 })
  }
}

// Points along the first axis for text about loops, along the second otherwise.
const embed = async (texts: readonly string[]) =>
  texts.map(text => [text.includes('loop') ? 1 : 0, text.includes('loop') ? 0 : 1, ...Array<number>(382).fill(0)])

const document = { id: '/loops.pdf', courseId: 'intro_python', title: 'Loops', authors: [] }

it('indexes a file, finds its passages by similarity and clears it', async () => {
  const db = await database()
  try {
    const search = createSupabasePassageSearch({ url: 'https://project.supabase.co', secretKey: 'k', embed, fetch: dataApi(db) })
    await search.indexDocument(document, [
      { text: 'about printing', section: 'Print', page: null },
      { text: 'a while loop', section: 'While', page: 2 },
    ])

    const found = await search.search('intro_python', 'loop', 5)
    expect(found.map(passage => passage.section)).toEqual(['While', 'Print'])
    expect(found[0]).toMatchObject({
      documentId: '/loops.pdf', documentTitle: 'Loops', courseId: 'intro_python', text: 'a while loop', page: 2,
    })
    expect(found[0]!.score).toBeCloseTo(1)
    expect(found[0]!.id).not.toBe(found[1]!.id)
    expect(await search.search('intro_python', '  ', 5)).toEqual([])

    await search.indexDocument(document, [])
    expect(await search.search('intro_python', 'loop', 5)).toEqual([])
  }
  finally {
    await db.close()
  }
})

it('records why a file has no passages and lists each file\'s status', async () => {
  const db = await database()
  try {
    const search = createSupabasePassageSearch({ url: 'https://project.supabase.co', secretKey: 'k', embed, fetch: dataApi(db) })
    await search.indexDocument(document, [{ text: 'a while loop', section: 'While', page: 2 }])

    await search.recordFailure(document, 'No text was found.')

    expect(await search.files('intro_python')).toEqual([{ url: '/loops.pdf', title: 'Loops', status: 'failed', error: 'No text was found.' }])
    expect(await search.search('intro_python', 'loop', 5)).toEqual([])
  }
  finally {
    await db.close()
  }
})
