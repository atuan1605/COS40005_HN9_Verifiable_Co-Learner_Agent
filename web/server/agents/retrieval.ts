import type { Passage, PassageSearch } from '../passage-search'

// How the Co-learner retrieves: how many passages each round reads (k), the
// score a passage must reach to be handed on, how many times the query may be
// rewritten, and how many passages the Teacher is given at most.
export interface RetrievalConfig {
  k: number
  threshold: number
  maxRewrites: number
  maxPassages: number
}

// The threshold is a cosine similarity, as the local passage search scores.
export const defaultRetrievalConfig: RetrievalConfig = { k: 5, threshold: 0.8, maxRewrites: 2, maxPassages: 3 }

export type RetrievalClassification = 'needs_reading' | 'no_retrieval'

export interface RetrievalRound {
  query: string
  passages: { id: string, score: number }[]
}

export interface Retrieval {
  classification: RetrievalClassification
  rounds: RetrievalRound[]
  // The passages above the threshold handed to the Teacher, best first.
  passages: Passage[]
}

const skipped = [
  // Greetings, thanks and idle check-ins.
  /^\s*(hi|hello|hey|yo|thanks|thank you|thx|ok|okay|good (morning|afternoon|evening)|bye|goodbye)\b[\s!.?]*$/i,
  // Progress questions, as the whole message.
  /^\s*(how am i doing|what('?s| is) my progress|what('?s| is) next|where am i|what should i do next|am i (on track|ready))[\s!.?]*$/i,
]

// Whether a turn is worth reading for. Only a greeting, a thanks or a progress
// question is skipped; a short concept request such as "explain slicing" is
// read for. Locked-module and out-of-course questions never reach here: the
// VerifyShield redirects them first.
export function classifyTurn(message: string): RetrievalClassification {
  const text = message.trim()
  return skipped.some(pattern => pattern.test(text)) ? 'no_retrieval' : 'needs_reading'
}

const stopwords = new Set(['a', 'an', 'and', 'are', 'can', 'could', 'do', 'does', 'how', 'i', 'in', 'is', 'it', 'me', 'my', 'of', 'on', 'please', 'the', 'this', 'to', 'what', 'why', 'with', 'you', 'your'])

function contentWords(text: string): string {
  return (text.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? []).filter(word => !stopwords.has(word)).join(' ')
}

// The rule-based rewrites: the question narrowed to its content words, then
// widened with the module it is about.
function ruleRewrites(message: string, moduleName: string): string[] {
  const words = contentWords(message)
  return [words, `${words} ${moduleName.toLowerCase()}`.trim()]
}

// Rewrites the question into standalone search queries, as a language model
// does from the conversation. Resolves to [] when it has none to offer.
export type QueryRewriter = (message: string, moduleName: string) => Promise<string[]>

// The rewrites tried after the question itself: the rewriter's when it gives
// any, otherwise the rule-based ones. Asked only when the question itself
// found nothing, so a turn that reads at once makes no extra model call.
async function rewrites(message: string, moduleName: string, rewrite?: QueryRewriter): Promise<string[]> {
  if (rewrite) {
    try {
      const written = (await rewrite(message, moduleName)).map(query => query.trim()).filter(Boolean)
      if (written.length) return written
    }
    catch (cause) {
      console.error(`Query rewrite failed: ${cause instanceof Error ? cause.message : String(cause)}`)
    }
  }
  return ruleRewrites(message, moduleName)
}

export async function retrievePassages(
  search: PassageSearch,
  courseId: string,
  message: string,
  moduleName: string,
  config: RetrievalConfig = defaultRetrievalConfig,
  rewrite?: QueryRewriter,
): Promise<Retrieval> {
  const rounds: RetrievalRound[] = []
  const tried = new Set<string>()
  const pending = [message.trim()]
  let rewritten = false
  while (rounds.length <= config.maxRewrites) {
    if (!pending.length) {
      if (rewritten || config.maxRewrites === 0) break
      rewritten = true
      pending.push(...await rewrites(message, moduleName, rewrite))
      continue
    }
    const query = pending.shift()!
    if (!query || tried.has(query)) continue
    tried.add(query)
    const found = await search.search(courseId, query, config.k)
    rounds.push({ query, passages: found.map(passage => ({ id: passage.id, score: passage.score })) })
    const passing = found.filter(passage => passage.score >= config.threshold)
    if (passing.length) {
      return { classification: 'needs_reading', rounds, passages: passing.slice(0, config.maxPassages) }
    }
  }
  return { classification: 'needs_reading', rounds, passages: [] }
}
