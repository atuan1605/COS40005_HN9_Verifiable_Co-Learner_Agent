import { editorFeatures, type EditorCounts } from './editor-observation'

interface Model {
  modelVersion: string
  intercept: number
  threshold: number
}

interface PromptModel extends Model {
  weights: string
  combiningMarkPattern: string
  featureCount: number
  maxLength: number
}

interface WindowModel extends Model {
  mean: number[]
  scale: number[]
  coefficients: number[]
}

interface Models {
  prompt: PromptModel
  activity: WindowModel
  forecast: WindowModel
}

export interface ModelResult {
  score: number
  positive: boolean
}

export interface PracticeMlResult {
  activity: ModelResult
  forecast: ModelResult | null
}

export const maxPromptCheckLength = 4000

let modelsRequest: Promise<Models> | undefined
let promptRequest: ReturnType<typeof readPromptModel> | undefined

async function fetchAsset(name: string) {
  const response = await fetch('/ml/' + name)
  if (!response.ok) throw new Error('The model could not be loaded.')
  return response
}

function loadModels(): Promise<Models> {
  modelsRequest ??= fetchAsset('models.json').then(response => response.json()).catch((error: unknown) => {
    modelsRequest = undefined
    throw error
  })
  return modelsRequest
}

async function readPromptModel() {
  const { prompt } = await loadModels()
  if (prompt.maxLength !== maxPromptCheckLength || prompt.featureCount !== 65536
    || !/^[a-z0-9-]+\.bin$/.test(prompt.weights)) {
    throw new Error('The prompt model is incompatible.')
  }
  const response = await fetchAsset(prompt.weights)
  if (!response.body) throw new Error('The model file is empty.')
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  const weights = await new Response(stream).arrayBuffer()
  if (weights.byteLength !== prompt.featureCount * 2 * Float64Array.BYTES_PER_ELEMENT) {
    throw new Error('The model weights are incomplete.')
  }
  return {
    ...prompt,
    weights: new DataView(weights),
    combiningMarks: new RegExp(prompt.combiningMarkPattern, 'gu'),
  }
}

function result(model: Model, logit: number): ModelResult {
  const score = 1 / (1 + Math.exp(-logit))
  if (!Number.isFinite(score)) throw new Error('The model returned an invalid score.')
  return { score, positive: score >= model.threshold }
}

function hashNgram(bytes: Uint8Array) {
  // scikit-learn FeatureHasher uses signed MurmurHash3 x86_32 with seed 0.
  let hash = 0
  let offset = 0
  for (; offset + 4 <= bytes.length; offset += 4) {
    const block = bytes[offset]! | bytes[offset + 1]! << 8 | bytes[offset + 2]! << 16 | bytes[offset + 3]! << 24
    hash ^= mixBlock(block)
    hash = hash << 13 | hash >>> 19
    hash = (Math.imul(hash, 5) + 0xe6546b64) | 0
  }
  let tail = 0
  for (let index = offset; index < bytes.length; index += 1) {
    tail |= bytes[index]! << ((index - offset) * 8)
  }
  hash ^= mixBlock(tail) ^ bytes.length
  hash = Math.imul(hash ^ hash >>> 16, 0x85ebca6b)
  hash = Math.imul(hash ^ hash >>> 13, 0xc2b2ae35)
  return hash ^ hash >>> 16
}

function mixBlock(block: number) {
  const mixed = Math.imul(block, 0xcc9e2d51)
  return Math.imul(mixed << 15 | mixed >>> 17, 0x1b873593)
}

export async function checkEnglishDraft(text: string): Promise<ModelResult> {
  const draft = text.trim()
  if (!draft || Array.from(draft).length > maxPromptCheckLength) {
    throw new Error('Enter an English draft of up to 4,000 characters.')
  }
  promptRequest ??= readPromptModel().catch((error: unknown) => {
    promptRequest = undefined
    throw error
  })
  const model = await promptRequest
  const encoder = new TextEncoder()
  const counts = new Map<number, number>()
  const normalized = draft.toLowerCase().normalize('NFKD').replace(model.combiningMarks, '')
  // Python str.split includes the four ASCII information separators and
  // excludes the byte order mark, unlike JavaScript's whitespace escape.
  for (const word of normalized.split(/[\p{White_Space}\u001c-\u001f]+/u)) {
    if (!word) continue
    const padded = Array.from(' ' + word + ' ')
    for (let length = 3; length <= 5; length += 1) {
      const positions = Math.max(padded.length - length + 1, 1)
      for (let offset = 0; offset < positions; offset += 1) {
        const ngram = padded.slice(offset, offset + length).join('')
        const index = Math.abs(hashNgram(encoder.encode(ngram))) % model.featureCount
        counts.set(index, (counts.get(index) ?? 0) + 1)
      }
      if (positions === 1) break
    }
  }
  let weightedLogit = 0
  let squaredNorm = 0
  for (const [index, count] of counts) {
    const weighted = count * model.weights.getFloat64(index * 8, true)
    squaredNorm += weighted * weighted
    weightedLogit += weighted * model.weights.getFloat64((model.featureCount + index) * 8, true)
  }
  return result(model, model.intercept + (squaredNorm > 0 ? weightedLogit / Math.sqrt(squaredNorm) : 0))
}

function scoreWindow(model: WindowModel, features: ReturnType<typeof editorFeatures>) {
  const logit = features.reduce((sum, feature, i) =>
    sum + (feature - model.mean[i]!) / model.scale[i]! * model.coefficients[i]!, model.intercept)
  return result(model, logit)
}

export async function scorePracticeWindow(
  bins: readonly EditorCounts[],
  alreadySubmitted: boolean | undefined,
): Promise<PracticeMlResult> {
  const features = editorFeatures(bins)
  const { activity, forecast } = await loadModels()
  return {
    activity: scoreWindow(activity, features),
    forecast: alreadySubmitted === false && (features[0] > 0 || features[4] > 0)
      ? scoreWindow(forecast, features)
      : null,
  }
}
