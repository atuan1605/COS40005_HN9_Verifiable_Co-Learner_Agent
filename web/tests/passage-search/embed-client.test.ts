import { expect, it } from 'vitest'
import { createEdgeEmbed } from '../../server/passage-search'

const options = { url: 'https://project.supabase.co', secretKey: 'sb_secret_test' }
const vector = (seed: number) => [seed, ...Array<number>(383).fill(0)]

it('sends texts to the embed function in small batches, with the key in the apikey header only', async () => {
  const requests: { url: string, headers: Headers, texts: string[] }[] = []
  const embed = createEdgeEmbed({
    ...options,
    fetch: async (url, init) => {
      const { texts } = JSON.parse(init!.body as string) as { texts: string[] }
      requests.push({ url: String(url), headers: new Headers(init!.headers), texts })
      return Response.json({ embeddings: texts.map(text => vector(Number(text))) })
    },
  })
  const texts = Array.from({ length: 9 }, (_, index) => String(index))

  expect(await embed(texts)).toEqual(texts.map(text => vector(Number(text))))
  expect(requests.map(request => request.texts.length)).toEqual([4, 4, 1])
  expect(requests[0]!.url).toBe('https://project.supabase.co/functions/v1/embed')
  expect(requests[0]!.headers.get('apikey')).toBe('sb_secret_test')
  expect(requests[0]!.headers.has('authorization')).toBe(false)
})

it.each([
  ['refuses the request', async () => new Response('no', { status: 401 })],
  ['answers with no vectors', async () => Response.json({ embeddings: [] })],
  ['answers with a short vector', async () => Response.json({ embeddings: [[1, 2]] })],
])('fails when the function %s, without naming the key', async (_, fetch) => {
  const failure = await createEdgeEmbed({ ...options, fetch })(['loops']).then(() => null, (error: Error) => error)
  expect(failure).toBeInstanceOf(Error)
  expect(failure!.message).not.toContain('sb_secret_test')
})

it('says a 401 is the key, and which key the function takes', async () => {
  const embed = createEdgeEmbed({ ...options, secretKey: 'eyJ.legacy.jwt', fetch: async () => new Response('no', { status: 401 }) })
  await expect(embed(['loops'])).rejects.toThrow('NUXT_SUPABASE_SECRET_KEY must be an sb_secret_ key')
  const failure = await embed(['loops']).catch((error: Error) => error.message)
  expect(failure).not.toContain('eyJ')
})

it('names only the status of any other refusal', async () => {
  const embed = createEdgeEmbed({ ...options, fetch: async () => new Response('no', { status: 500 }) })
  await expect(embed(['loops'])).rejects.toThrow(/^The embed function answered 500\.$/)
})
