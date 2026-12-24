import type { CoursePassageSearch, Passage, PassageSearch } from '../passage-search'
import { adaptiveResearch, type AdaptiveResearchOptions, type AdaptiveResearchTrace, type ResearchModuleContent } from './adaptive-research'
import type { ReadingSuggestion, ResearchFindings } from '../../shared/turn'
import { passageFindingId, passageFindingText, passageRecord } from '../../shared/turn'
import type { TeacherContext } from './contexts'

// How the Teacher researches: how many passages each round reads (k), the
// score a passage must reach to be handed on, how many times the query may be
// rewritten, and how many passages the Teacher is given at most.
export interface ResearchConfig {
  k: number
  threshold: number
  maxRewrites: number
  maxPassages: number
}

// The threshold is a cosine similarity of gte-small vectors. It was chosen over the labelled
// questions of `pnpm off-eval:find`; off-eval/README.md records the measurement.
export const defaultResearchConfig: ResearchConfig = { k: 5, threshold: 0.85, maxRewrites: 2, maxPassages: 3 }

// The classification a search is stored with. These values are the ones the
// decision log already holds; they do not change with the decision's names.
type ResearchClassification = 'needs_reading' | 'no_retrieval'

export interface ResearchRound {
  query: string
  passages: { id: string, score: number }[]
}

export interface ResearchResult {
  adaptive?: AdaptiveResearchTrace
  moduleContents?: ResearchModuleContent[]
  classification: ResearchClassification
  rounds: ResearchRound[]
  // The passages above the threshold handed to the Teacher, best first. Adaptive research hands on
  // those its assessment found to support the answer.
  passages: Passage[]
  // Adaptive research only: the best passages above the threshold, whatever the assessment made of them.
  cleared?: Passage[]
}

// The server-bound scope of one research operation: the course to search and
// the module the student is on, which the rewriter and the assessor are told.
interface ResearchScope {
  courseId: string
  moduleName: string
}

const stopwords = new Set(['a', 'an', 'and', 'are', 'can', 'could', 'do', 'does', 'how', 'i', 'in', 'is', 'it', 'me', 'my', 'of', 'on', 'please', 'the', 'this', 'to', 'what', 'why', 'with', 'you', 'your'])

function contentWords(text: string): string {
  return (text.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? []).filter(word => !stopwords.has(word)).join(' ')
}

// The rule-based rewrite: the question narrowed to its content words. The module name is not
// added: Extra Materials carry no module, and it made every unrelated question match.
function ruleRewrites(message: string): string[] {
  return [contentWords(message)]
}

// Rewrites the question into standalone search queries, as a language model
// does from the conversation. Resolves to [] when it has none to offer.
export type QueryRewriter = (message: string, moduleName: string, conversation: TeacherContext['conversation']) => Promise<string[]>

// The rewrites tried after the question itself: the rewriter's when it gives
// any, otherwise the rule-based one. Asked only when the question itself
// found nothing, so a turn that reads at once makes no extra model call.
async function rewrites(message: string, moduleName: string, conversation: TeacherContext['conversation'], rewrite?: QueryRewriter): Promise<string[]> {
  if (rewrite) {
    try {
      const written = (await rewrite(message, moduleName, conversation)).map(query => query.trim()).filter(Boolean)
      if (written.length) return written
    }
    catch (cause) {
      console.error(`Query rewrite failed: ${cause instanceof Error ? cause.message : String(cause)}`)
    }
  }
  return ruleRewrites(message)
}

// A passage search threw. It keeps the rounds completed before the failure, so
// the turn can record what was read.
export class ResearchSearchFailed extends Error {
  constructor(readonly rounds: ResearchRound[], cause: unknown) {
    super(`Passage search failed: ${cause instanceof Error ? cause.message : String(cause)}`, { cause })
    this.name = 'ResearchSearchFailed'
  }
}

// The search adaptive research is given: bound to the course by the server, so an action supplies a
// query and never a course. Extra Materials are open to the whole course, whatever is unlocked.
function courseSearch(search: PassageSearch, courseId: string): CoursePassageSearch {
  return {
    async search(query, limit) {
      const found = await search.search(courseId, query, limit)
      return found.filter(passage => passage.courseId === courseId).slice(0, limit)
    },
  }
}

export async function researchOperation(
  scope: ResearchScope,
  question: string,
  conversation: TeacherContext['conversation'],
  search: PassageSearch,
  config: ResearchConfig = defaultResearchConfig,
  rewrite?: QueryRewriter,
  adaptive?: AdaptiveResearchOptions,
): Promise<ResearchResult> {
  if (adaptive) return adaptiveResearch(question, scope.moduleName, courseSearch(search, scope.courseId), config, adaptive)
  const rounds: ResearchRound[] = []
  const tried = new Set<string>()
  const pending = [question.trim()]
  let rewritten = false
  while (rounds.length <= config.maxRewrites) {
    if (!pending.length) {
      if (rewritten || config.maxRewrites === 0) break
      rewritten = true
      pending.push(...await rewrites(question, scope.moduleName, conversation, rewrite))
      continue
    }
    const query = pending.shift()!
    if (!query || tried.has(query)) continue
    tried.add(query)
    let found: Passage[]
    try {
      found = await search.search(scope.courseId, query, config.k)
    }
    catch (cause) {
      throw new ResearchSearchFailed(rounds.map(round => ({ query: round.query, passages: [...round.passages] })), cause)
    }
    rounds.push({ query, passages: found.map(passage => ({ id: passage.id, score: passage.score })) })
    const passing = found.filter(passage => passage.score >= config.threshold)
    if (passing.length) {
      return { classification: 'needs_reading', rounds, passages: passing.slice(0, config.maxPassages) }
    }
  }
  return { classification: 'needs_reading', rounds, passages: [] }
}

// One passage the server chose for a plan or a revision, with the module it
// belongs to, so the finding can name that module in its sentence.
export interface ResearchPassage {
  moduleId: string
  moduleName: string
  passage: ReadingSuggestion
}

// The research a plan or revision decision keeps beside it: one finding per
// passage, worded as the Teacher's research findings. The server chooses the
// passages; this builder only states them.
export function researchFindingsFor(passages: readonly ResearchPassage[]): ResearchFindings {
  const seen = new Set<string>()
  const findings = passages.flatMap(({ moduleId, moduleName, passage }) => {
    if (seen.has(passage.passageId)) return []
    seen.add(passage.passageId)
    const record = passageRecord(passage.passageId)
    return [{
      id: passageFindingId(moduleId, record),
      record,
      moduleId,
      text: passageFindingText(moduleName, passage),
      documentTitle: passage.documentTitle,
      section: passage.section,
      page: passage.page,
    }]
  })
  return { findings: findings.sort((left, right) => left.id.localeCompare(right.id)) }
}
