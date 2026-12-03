import { z } from 'zod'
import { callWithin } from '../bounded-call'
import type { AuthorizedPassageSearch, Passage } from '../passage-search'
import type { ResearchConfig, ResearchResult, ResearchRound } from './research'

const id = z.string().trim().min(1).max(256)
export const researchAssessmentSchema = z.object({
  coverage: z.enum(['sufficient', 'partial', 'insufficient', 'conflicting']),
  supportingPassageIds: z.array(id).max(3),
  supportingModuleIds: z.array(id).max(4),
  conflictingPassageIds: z.array(id).max(8),
  next: z.discriminatedUnion('type', [
    z.object({ type: z.literal('finish') }).strict(),
    z.object({ type: z.literal('search'), queries: z.array(z.string().trim().min(1).max(256)).min(1).max(3) }).strict(),
    z.object({ type: z.literal('module'), moduleIds: z.array(id).min(1).max(4) }).strict(),
  ]),
}).strict()
export type ResearchAssessment = z.infer<typeof researchAssessmentSchema>

export interface ResearchModuleContent { id: string, title: string, text: string }
export interface ResearchLearningSummary { moduleId: string, unresolved: number }
export interface ResearchAssessmentInput {
  question: string
  moduleName: string
  learning: readonly ResearchLearningSummary[]
  allowedModules: readonly { id: string, title: string }[]
  passages: readonly Passage[]
  moduleContents: readonly ResearchModuleContent[]
  round: number
  remaining: { rounds: number, queries: number, tools: number, assessments: number }
}
export type ResearchAssessor = (input: ResearchAssessmentInput, signal: AbortSignal) => Promise<unknown>
export interface AdaptiveResearchOptions {
  moduleIds: readonly string[]
  modules: readonly ResearchModuleContent[]
  learning?: readonly ResearchLearningSummary[]
  assess: ResearchAssessor
  // Overrides may reduce, never raise, the hard phase ceilings.
  limits?: Partial<ResearchLimits>
}
export interface ResearchLimits {
  rounds: number
  queries: number
  tools: number
  assessments: number
  milliseconds: number
}
export type ResearchStopReason = 'sufficient' | 'insufficient' | 'conflicting' | 'budget' | 'timeout' | 'invalid' | 'failed'
export interface AdaptiveResearchTrace {
  route: 'standard' | 'agentic'
  stopReason: ResearchStopReason
  coverage: ResearchAssessment['coverage']
  rounds: number
  searchQueries: number
  toolCalls: number
  assessments: number
  steps: ({ kind: 'search', round: number, query: string, passageIds: string[] }
    | { kind: 'module', round: number, moduleId: string }
    | { kind: 'assessment', round: number, coverage: ResearchAssessment['coverage'], supportingPassageIds: string[], conflictingPassageIds: string[], supportingModuleIds: string[], next: ResearchAssessment['next']['type'] })[]
}

const ceilings: ResearchLimits = { rounds: 3, queries: 4, tools: 8, assessments: 3, milliseconds: 10_000 }

function limitsFor(overrides: AdaptiveResearchOptions['limits']): ResearchLimits {
  const limits = { ...ceilings }
  for (const key of Object.keys(ceilings) as (keyof ResearchLimits)[]) {
    const value = overrides?.[key] ?? ceilings[key]
    if (!Number.isSafeInteger(value) || value < (key === 'milliseconds' ? 1 : 0)) throw new Error('Invalid research budget.')
    limits[key] = Math.min(value, ceilings[key])
  }
  return limits
}

// Called only by the component's research operation. The search capability is
// already server-bound; this workflow never receives a raw store or a course selector.
export async function adaptiveResearch(
  question: string, moduleName: string, search: AuthorizedPassageSearch,
  config: ResearchConfig, options: AdaptiveResearchOptions,
): Promise<ResearchResult> {
  const limits = limitsFor(options.limits)
  const allowed = new Set(options.moduleIds)
  const availableModules = new Map(options.modules.filter(module => allowed.has(module.id)).map(module =>
    [module.id, { id: module.id, title: module.title.slice(0, 160), text: module.text.slice(0, 1500) }]))
  const learning = (options.learning ?? []).filter(item => allowed.has(item.moduleId) && Number.isFinite(item.unresolved) && item.unresolved >= 0)
    .slice(0, 16).map(item => ({ moduleId: item.moduleId, unresolved: Math.min(100, Math.floor(item.unresolved)) }))
  const trace: AdaptiveResearchTrace = { route: 'standard', stopReason: 'insufficient', coverage: 'insufficient', rounds: 0, searchQueries: 0, toolCalls: 0, assessments: 0, steps: [] }
  const rounds: ResearchRound[] = []
  const passages = new Map<string, Passage>()
  const modules = new Map<string, ResearchModuleContent>()
  const tried = new Set<string>()
  let supportedPassages: Passage[] = [], supportedModules: ResearchModuleContent[] = []
  const active = (signal: AbortSignal) => { if (signal.aborted) throw new Error('Research stopped.') }

  async function retrieve(queries: string[], signal: AbortSignal) {
    const pending = [...new Set(queries)].filter(query => !tried.has(query))
      .slice(0, Math.min(limits.queries - trace.searchQueries, limits.tools - trace.toolCalls))
    if (!pending.length) { trace.stopReason = 'budget'; return false }
    trace.rounds++
    // Reserve every independent request before starting any of them.
    trace.searchQueries += pending.length
    trace.toolCalls += pending.length
    for (const query of pending) tried.add(query)
    const steps = pending.map(query => ({ kind: 'search' as const, round: trace.rounds, query, passageIds: [] as string[] }))
    trace.steps.push(...steps)
    const results = await Promise.all(pending.map(query => search.search(query, Math.min(5, config.k))))
    active(signal)
    for (const [index, found] of results.entries()) {
      rounds.push({ query: pending[index]!, passages: found.map(passage => ({ id: passage.id, score: passage.score })) })
      steps[index]!.passageIds = found.map(passage => passage.id)
      for (const passage of found) {
        if (Number.isFinite(passage.score) && passage.score >= config.threshold) passages.set(passage.id, {
          id: passage.id, documentId: passage.documentId, documentTitle: passage.documentTitle.slice(0, 160),
          courseId: passage.courseId, section: passage.section.slice(0, 160), page: passage.page,
          text: passage.text.slice(0, 1500), score: passage.score,
        })
      }
    }
    return true
  }

  const result = await callWithin(limits.milliseconds, async signal => {
    const first = question.trim().slice(0, 256)
    if (!first) return
    if (!limits.rounds || !limits.assessments || !await retrieve([first], signal)) { trace.stopReason = 'budget'; return }
    while (trace.assessments < limits.assessments) {
      active(signal)
      const shown = [...passages.values()].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, 8)
      const input: ResearchAssessmentInput = {
        question: question.slice(0, 1000), moduleName: moduleName.slice(0, 160), learning,
        allowedModules: [...availableModules.values()].slice(0, 32).map(({ id, title }) => ({ id, title })),
        passages: shown, moduleContents: [...modules.values()], round: trace.rounds,
        remaining: { rounds: limits.rounds - trace.rounds, queries: limits.queries - trace.searchQueries, tools: limits.tools - trace.toolCalls, assessments: limits.assessments - trace.assessments - 1 },
      }
      trace.assessments++
      const parsed = researchAssessmentSchema.safeParse(await options.assess(structuredClone(input), signal))
      active(signal)
      if (!parsed.success) { trace.stopReason = 'invalid'; return }
      const assessment = parsed.data
      const shownIds = new Set(shown.map(passage => passage.id))
      if ([...assessment.supportingPassageIds, ...assessment.conflictingPassageIds].some(id => !shownIds.has(id))
        || assessment.supportingPassageIds.some(id => assessment.conflictingPassageIds.includes(id))
        || assessment.supportingModuleIds.some(id => !modules.has(id))
        || (assessment.next.type === 'module' && assessment.next.moduleIds.some(id => !availableModules.has(id)))
        || (assessment.coverage === 'sufficient' && !assessment.supportingPassageIds.length && !assessment.supportingModuleIds.length)) {
        trace.stopReason = 'invalid'; return
      }
      // Keep the content that was actually shown and assessed. A later query
      // may see a re-ingested document with the same stable passage id.
      supportedPassages = [...new Set(assessment.supportingPassageIds)].map(id => structuredClone(shown.find(passage => passage.id === id)!))
      supportedModules = [...new Set(assessment.supportingModuleIds)].map(id => structuredClone(modules.get(id)!))
      trace.coverage = assessment.coverage
      trace.steps.push({ kind: 'assessment', round: trace.rounds, coverage: assessment.coverage,
        supportingPassageIds: supportedPassages.map(passage => passage.id), conflictingPassageIds: [...assessment.conflictingPassageIds], supportingModuleIds: supportedModules.map(module => module.id), next: assessment.next.type })
      for (const id of assessment.conflictingPassageIds) passages.delete(id)
      if (assessment.coverage === 'sufficient' || assessment.next.type === 'finish') {
        trace.stopReason = assessment.coverage === 'partial' ? 'insufficient' : assessment.coverage
        return
      }
      if (trace.rounds >= limits.rounds || trace.assessments >= limits.assessments || trace.toolCalls >= limits.tools) { trace.stopReason = 'budget'; return }
      trace.route = 'agentic'
      if (assessment.next.type === 'search') {
        if (!await retrieve(assessment.next.queries, signal)) return
      }
      else {
        const requested = [...new Set(assessment.next.moduleIds)]
        const unread = requested.filter(id => !modules.has(id)).slice(0, limits.tools - trace.toolCalls)
        if (!unread.length) { trace.stopReason = 'budget'; return }
        trace.rounds++
        trace.toolCalls += unread.length
        for (const moduleId of unread) {
          modules.set(moduleId, availableModules.get(moduleId)!)
          trace.steps.push({ kind: 'module', round: trace.rounds, moduleId })
        }
      }
    }
    trace.stopReason = 'budget'
  })
  if (result.status === 'timeout') trace.stopReason = 'timeout'
  if (result.status === 'failed') trace.stopReason = 'failed'
  // Snapshot before returning: a non-cancellable local search may finish after
  // the deadline, but can neither change the released result nor start another call.
  return structuredClone({
    classification: 'needs_reading', rounds,
    passages: supportedPassages.slice(0, config.maxPassages),
    moduleContents: supportedModules, adaptive: trace,
  })
}
