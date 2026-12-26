// What the deployed `embed` Edge Function must keep doing for Find and indexing to work. The
// checks take an Embed or a fetch, so they are tested offline with fakes.
// The offline command (off-eval/embed) and the SysEval Search section run the same checks.
import { embeddingDimensions, type Embed } from '../passage-search'

export interface CheckResult {
  name: string
  passed: boolean
  detail: string
}

export interface FunctionAccess {
  url: string
  secretKey: string
  fetch?: typeof fetch
}

// How far a vector's length may be from 1, and how alike two vectors of one text must be.
const lengthTolerance = 1e-3
const sameSimilarity = 0.9999

const query = 'how do I repeat something ten times'

// More than one request's limit of 4, and all different, so a wrong order shows.
const batchTexts = [
  'A for loop repeats a block once for each item.',
  'A while loop repeats while its condition is true.',
  'break leaves the loop early.',
  'continue skips to the next turn of the loop.',
  'A function returns a value with return.',
  'A list keeps its items in order.',
  'A dictionary maps keys to values.',
  'input gives the typed line as text.',
  'A traceback names the line that failed.',
]

// Written before the first run: do not reword one to make it pass.
export const pairs = [
  { text: 'how do I repeat code ten times', related: 'Use a for loop with range to run a block a set number of times.', unrelated: 'Install Python from the official website and tick Add to PATH.' },
  { text: 'my loop never stops', related: 'A while loop runs forever when its condition never becomes false.', unrelated: 'Python was named after a British comedy group.' },
  { text: 'who created Python', related: 'Guido van Rossum started the language at Christmas 1989.', unrelated: 'A list can be changed after it is made.' },
  { text: 'my function gives None', related: 'A function with no return statement returns None.', unrelated: 'A virtual environment keeps one project\'s packages apart.' },
  { text: 'adding a number to user input fails', related: 'input always returns a string, so convert it with int first.', unrelated: 'Comments begin with a hash and are ignored when the program runs.' },
  { text: 'windows cannot find the python command', related: 'If python is not recognised, add the Python folder to the PATH variable.', unrelated: 'Floating point numbers cannot store 0.1 exactly.' },
]

async function check(name: string, run: () => Promise<{ passed: boolean, detail: string }>): Promise<CheckResult> {
  try {
    return { name, ...await run() }
  }
  catch (error) {
    return { name, passed: false, detail: error instanceof Error ? error.message : String(error) }
  }
}

const length = (vector: number[]) => Math.hypot(...vector)

function similarity(left: number[], right: number[]): number {
  return left.reduce((sum, value, index) => sum + value * right[index]!, 0) / (length(left) * length(right))
}

export function checkKeyAccepted(embed: Embed) {
  return check('The configured key is accepted', async () => {
    await embed([query])
    return { passed: true, detail: 'the function answered with a vector' }
  })
}

export function checkVectors(embed: Embed) {
  return check(`Vectors have ${embeddingDimensions} finite dimensions and unit length`, async () => {
    const vectors = await embed(batchTexts.slice(0, 2))
    const shaped = vectors.length === 2 && vectors.every(vector => vector.length === embeddingDimensions && vector.every(Number.isFinite))
    if (!shaped) return { passed: false, detail: `got ${vectors.length} vectors of ${vectors.map(vector => vector.length).join(', ')} dimensions` }
    const lengths = vectors.map(length)
    return {
      passed: lengths.every(value => Math.abs(value - 1) <= lengthTolerance),
      detail: `lengths ${lengths.map(value => value.toFixed(5)).join(', ')}`,
    }
  })
}

export function checkRepeatable(embed: Embed) {
  return check('The same text embeds the same twice', async () => {
    const [first] = await embed([query])
    const [second] = await embed([query])
    const alike = similarity(first!, second!)
    return { passed: alike >= sameSimilarity, detail: `similarity ${alike.toFixed(5)}` }
  })
}

export function checkBatch(embed: Embed) {
  return check(`${batchTexts.length} texts come back complete and in order`, async () => {
    const together = await embed(batchTexts)
    if (together.length !== batchTexts.length) return { passed: false, detail: `got ${together.length} vectors` }
    const wrong: number[] = []
    for (const [index, text] of batchTexts.entries()) {
      const [alone] = await embed([text])
      if (!(similarity(together[index]!, alone!) >= sameSimilarity)) wrong.push(index + 1)
    }
    return { passed: !wrong.length, detail: wrong.length ? `differs from its own embedding at text ${wrong.join(', ')}` : 'each matches its own embedding' }
  })
}

export function checkMeaning(embed: Embed) {
  return check('Each text is closer to its related text than to its unrelated one', async () => {
    const vectors = await embed(pairs.flatMap(pair => [pair.text, pair.related, pair.unrelated]))
    const margins = pairs.map((pair, index) => {
      const [text, related, unrelated] = vectors.slice(index * 3, index * 3 + 3)
      return { text: pair.text, margin: similarity(text!, related!) - similarity(text!, unrelated!) }
    })
    const wrong = margins.filter(item => !(item.margin > 0))
    return {
      passed: !wrong.length,
      detail: wrong.length
        ? `not closer: ${wrong.map(item => item.text).join('; ')}`
        : `${margins.length}/${margins.length} pairs, smallest margin ${Math.min(...margins.map(item => item.margin)).toFixed(3)}`,
    }
  })
}

// A raw request, so what the server would never send can be tried.
function refusal(name: string, { url, fetch: send = fetch }: FunctionAccess, key: string | null, texts: string[], status: number) {
  return check(name, async () => {
    const response = await send(new URL('/functions/v1/embed', url), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(key === null ? {} : { apikey: key }) },
      body: JSON.stringify({ texts }),
      signal: AbortSignal.timeout(30_000),
    })
    return { passed: response.status === status, detail: `answered ${response.status}, expected ${status}` }
  })
}

const refusals: readonly { id: string, name: string, key: (access: FunctionAccess) => string | null, texts: string[], status: number }[] = [
  { id: 'no-key', name: 'A request with no key is refused', key: () => null, texts: [query], status: 401 },
  { id: 'made-up-key', name: 'A made-up key is refused', key: () => 'sb_secret_off-eval-made-up-key', texts: [query], status: 401 },
  { id: 'empty-list', name: 'An empty list is refused', key: access => access.secretKey, texts: [], status: 400 },
  { id: 'too-many', name: '5 texts in one request are refused', key: access => access.secretKey, texts: batchTexts.slice(0, 5), status: 400 },
]

const runRefusal = (item: typeof refusals[number], access: FunctionAccess) =>
  refusal(item.name, access, item.key(access), item.texts, item.status)

export async function checkRefusals(access: FunctionAccess): Promise<CheckResult[]> {
  const results: CheckResult[] = []
  for (const item of refusals) results.push(await runRefusal(item, access))
  return results
}

export interface EmbedCheck {
  id: string
  title: string
  // What the check asks of the function.
  prompt: string
  run: (embed: Embed, access: FunctionAccess) => Promise<CheckResult>
}

// Every check by name, so one can be run alone.
export const embedChecks: readonly EmbedCheck[] = [
  { id: 'key-accepted', title: 'The configured key is accepted', prompt: `Embed "${query}" with the server's key.`, run: embed => checkKeyAccepted(embed) },
  { id: 'vectors', title: 'Vectors have the right shape', prompt: 'Embed two texts and read the vectors.', run: embed => checkVectors(embed) },
  { id: 'repeatable', title: 'The same text embeds the same', prompt: `Embed "${query}" twice.`, run: embed => checkRepeatable(embed) },
  { id: 'batch', title: 'A batch comes back in order', prompt: `Embed ${batchTexts.length} texts together, then each alone.`, run: embed => checkBatch(embed) },
  { id: 'meaning', title: 'Meaning is kept', prompt: `Compare ${pairs.length} texts with a related and an unrelated text.`, run: embed => checkMeaning(embed) },
  ...refusals.map(item => ({
    id: item.id,
    title: item.name,
    prompt: `Send ${item.texts.length} text(s) and expect status ${item.status}.`,
    run: (_embed: Embed, access: FunctionAccess) => runRefusal(item, access),
  })),
]

export async function runEmbedChecks(embed: Embed, access: FunctionAccess): Promise<CheckResult[]> {
  const results: CheckResult[] = []
  for (const item of embedChecks) results.push(await item.run(embed, access))
  return results
}

// The time of one query, the median of a few: reported, never judged.
export async function queryLatency(embed: Embed, now: () => number = () => performance.now()): Promise<number> {
  const times: number[] = []
  for (let run = 0; run < 5; run++) {
    const started = now()
    await embed([query])
    times.push(now() - started)
  }
  return times.sort((left, right) => left - right)[2]!
}

export function renderCheck({ name, passed, detail }: CheckResult): string {
  return `${passed ? 'PASS' : 'FAIL'} ${name} (${detail})`
}
