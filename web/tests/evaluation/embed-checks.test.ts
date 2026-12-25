import { describe, expect, it } from 'vitest'
import {
  checkBatch, checkKeyAccepted, checkMeaning, checkRefusals, checkRepeatable, checkVectors,
  pairs, queryLatency, renderCheck, runEmbedChecks,
} from '../../off-eval/embed/checks'
import { createEdgeEmbed, type Embed } from '../../server/passage-search'

const access = { url: 'https://project.supabase.co', secretKey: 'sb_secret_test' }

// A unit vector along the given directions.
function unit(...directions: number[]): number[] {
  const vector = Array<number>(384).fill(0)
  for (const direction of directions) vector[direction] = 1 / Math.sqrt(directions.length)
  return vector
}

// Each text has its own direction; a pair's text also points along its related one.
const known = new Map<string, number>()
function direction(text: string): number {
  if (!known.has(text)) known.set(text, known.size)
  return known.get(text)!
}
const good: Embed = async texts => texts.map((text) => {
  const pair = pairs.find(item => item.text === text)
  return pair ? unit(direction(text), direction(pair.related)) : unit(direction(text))
})

// As the deployed function answers.
const deployed: typeof fetch = async (_, init) => {
  if (new Headers(init!.headers).get('apikey') !== access.secretKey) return new Response('no', { status: 401 })
  const { texts } = JSON.parse(init!.body as string) as { texts: string[] }
  if (!texts.length || texts.length > 4) return new Response('no', { status: 400 })
  return Response.json({ embeddings: await good(texts) })
}

describe('the embed function checks', () => {
  it('all pass against a function that behaves', async () => {
    const results = await runEmbedChecks(createEdgeEmbed({ ...access, fetch: deployed }), { ...access, fetch: deployed })
    expect(results.filter(result => !result.passed)).toEqual([])
    expect(results).toHaveLength(9)
  })

  it('says why a refused key fails', async () => {
    const legacy = createEdgeEmbed({ ...access, secretKey: 'eyJ.legacy.jwt', fetch: deployed })
    const result = await checkKeyAccepted(legacy)
    expect(result.passed).toBe(false)
    expect(result.detail).toContain('must be an sb_secret_ key')
    expect(renderCheck(result)).toMatch(/^FAIL The configured key is accepted /)
    expect(renderCheck(result)).not.toContain('eyJ')
  })

  it.each<[string, Embed]>([
    ['are too short', async texts => texts.map(() => [1, 0])],
    ['are not finite', async texts => texts.map(() => [Number.NaN, ...unit(0).slice(1)])],
    ['are not of unit length', async texts => texts.map(() => unit(0).map(value => value * 2))],
  ])('fails vectors that %s', async (_, embed) => {
    expect((await checkVectors(embed)).passed).toBe(false)
  })

  it('fails a text that embeds differently the second time', async () => {
    let calls = 0
    expect((await checkRepeatable(async () => [unit(calls++)])).passed).toBe(false)
  })

  it('fails a batch that comes back out of order or short', async () => {
    const reversed: Embed = async texts => (await good(texts)).reverse()
    expect(await checkBatch(reversed)).toMatchObject({ passed: false, detail: expect.stringContaining('at text 1') })
    const short: Embed = async texts => (await good(texts)).slice(0, 4)
    expect((await checkBatch(short)).passed).toBe(false)
  })

  it('fails a text that is no closer to its related text', async () => {
    const same: Embed = async texts => texts.map(() => unit(0))
    expect(await checkMeaning(same)).toMatchObject({ passed: false, detail: expect.stringContaining(pairs[0]!.text) })
  })

  it('fails a function that answers what it should refuse', async () => {
    const open: typeof fetch = async () => Response.json({ embeddings: [] })
    expect((await checkRefusals({ ...access, fetch: open })).map(result => result.passed)).toEqual([false, false, false, false])
  })

  it('sends no key, a made-up key, then the wrong numbers of texts', async () => {
    const sent: [string | null, number][] = []
    await checkRefusals({
      ...access,
      fetch: async (url, init) => {
        sent.push([new Headers(init!.headers).get('apikey'), (JSON.parse(init!.body as string) as { texts: string[] }).texts.length])
        return deployed(url, init)
      },
    })
    expect(sent).toEqual([[null, 1], [expect.not.stringMatching(access.secretKey), 1], [access.secretKey, 0], [access.secretKey, 5]])
  })

  it('reports the median time of a query', async () => {
    const times = [0, 5, 10, 100, 200, 207, 300, 303, 400, 450]
    expect(await queryLatency(good, () => times.shift()!)).toBe(7)
  })
})
