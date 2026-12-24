import { defaultResearchConfig, researchOperation, type AdaptiveResearchOptions, type ResearchAssessment, type ResearchAssessmentInput, type ResearchConfig, type ResearchResult } from '../../server/agents'
import type { Passage, PassageSearch } from '../../server/passage-search'
import type { ResearchCoverage, ResearchStopReason, ResearchTrace } from '../../shared/research'

// The comparison drives the one public research operation twice on the same
// fixtures: the legacy Standard search, and the adaptive run that uses the
// server-bound authorized search and may itself settle as Standard when the
// first assessment is sufficient. The search and the assessor are scripted, so
// every result is deterministic. This measures the workflow and its guards,
// not the quality of a language model.

const courseId = 'python'
export const comparisonConfig: ResearchConfig = defaultResearchConfig
export const comparisonLimits = { rounds: 3, queries: 4, tools: 8, assessments: 3, milliseconds: 10_000 } as const
// Pinned by create-agents.ts and research-assessment-model.test.ts, which owns the provider seam.
export const assessmentMaxOutputTokens = 512

export type QuestionKind = 'simple' | 'multi-part' | 'prerequisite-gap' | 'conflicting' | 'insufficient-evidence'

export interface ResearchFixture {
  id: string
  kind: QuestionKind
  question: string
  moduleName: string
  moduleIds: string[]
  modules: readonly { id: string, title: string, text: string }[]
  passages: readonly Passage[]
  // Scripted results per query. A query absent here finds nothing.
  answers: Record<string, readonly string[]>
  expected: readonly string[]
  // Called once per assessment, with the 1-based assessment number.
  assess: (input: ResearchAssessmentInput, call: number) => ResearchAssessment
}

export interface RouteReport {
  // Which run produced the row. route is the workflow's own route, so an
  // adaptive run that stops on its first assessment has mode agentic and route standard.
  mode: 'standard' | 'agentic'
  route: 'standard' | 'agentic'
  stopReason: ResearchStopReason | null
  coverage: ResearchCoverage | null
  delivered: string[]
  moduleIds: string[]
  relevance: { expected: string[], hit: string[], missed: string[], extra: string[] }
  support: { supporting: number, conflicting: number, uncertainty: boolean | null }
  calls: { searchQueries: number, toolCalls: number, assessments: number, rewrites: number }
  tokens: { input: 0, output: 0, source: 'scripted' }
  latencyMs: number
}

export interface FixtureReport {
  id: string
  kind: QuestionKind
  question: string
  standard: RouteReport
  agentic: RouteReport
}

export interface TraceCase {
  id: string
  stopReason: ResearchStopReason
  coverage: ResearchCoverage
  failureStage?: 'search' | 'assessment'
  calls: { searchQueries: number, toolCalls: number, assessments: number }
  steps: string[]
}

export interface LimitSweepRow {
  fixture: string
  defaultStop: ResearchStopReason | null
  oneRound: ResearchStopReason | null
  oneQuery: ResearchStopReason | null
  oneAssessment: ResearchStopReason | null
  oneTool: ResearchStopReason | null
}

export interface ComparisonReport {
  source: 'scripted'
  note: string
  fixtures: FixtureReport[]
  traces: TraceCase[]
  limits: {
    defaults: typeof comparisonLimits
    assessmentMaxOutputTokens: number
    sweep: LimitSweepRow[]
  }
}

export function passage(id: string, moduleId: string, text: string, options: { visible?: boolean } = {}): Passage {
  return {
    id, documentId: `doc-${id}`, documentTitle: `${moduleId} notes`, courseId,
    section: id, page: 1, text, score: 0, access: { moduleId, studentVisible: options.visible ?? true },
  }
}

function harnessSearch(passages: readonly Passage[], answers: Record<string, readonly string[]>): { search: PassageSearch, queries: string[] } {
  const queries: string[] = []
  const byId = new Map(passages.map(item => [item.id, item]))
  return {
    queries,
    search: {
      async indexDocument() {},
      async search(course, query, limit) {
        if (course !== courseId) return []
        queries.push(query)
        return (answers[query] ?? []).flatMap(id => {
          const found = byId.get(id)
          return found ? [{ ...found, score: 0.95 }] : []
        }).slice(0, limit)
      },
    },
  }
}

function routeReport(mode: RouteReport['mode'], result: ResearchResult, searchQueries: number, rewrites: number, latencyMs: number, fixture: ResearchFixture): RouteReport {
  const delivered = result.passages.map(item => item.id)
  const moduleIds = (result.moduleContents ?? []).map(item => item.id)
  const trace = result.adaptive
  const lastAssessment = trace ? [...trace.steps].reverse().find(step => step.kind === 'assessment') : undefined
  const conflicting = trace
    ? trace.steps.reduce((most, step) => step.kind === 'assessment' ? Math.max(most, step.conflictingPassageIds.length) : most, 0)
    : 0
  return {
    mode,
    route: trace?.route ?? 'standard',
    stopReason: trace?.stopReason ?? null,
    coverage: trace?.coverage ?? null,
    delivered,
    moduleIds,
    relevance: {
      expected: [...fixture.expected],
      hit: delivered.filter(id => fixture.expected.includes(id)),
      missed: fixture.expected.filter(id => !delivered.includes(id)),
      extra: delivered.filter(id => !fixture.expected.includes(id)),
    },
    support: {
      supporting: lastAssessment?.kind === 'assessment'
        ? lastAssessment.supportingPassageIds.length + lastAssessment.supportingModuleIds.length
        : 0,
      conflicting,
      uncertainty: trace ? trace.coverage !== 'sufficient' : null,
    },
    calls: {
      searchQueries,
      toolCalls: trace?.toolCalls ?? 0,
      assessments: trace?.assessments ?? 0,
      rewrites,
    },
    tokens: { input: 0, output: 0, source: 'scripted' },
    latencyMs: Math.round(latencyMs * 100) / 100,
  }
}

async function runStandard(fixture: ResearchFixture): Promise<RouteReport> {
  const harness = harnessSearch(fixture.passages, fixture.answers)
  let rewrites = 0
  const started = performance.now()
  const result = await researchOperation(
    { courseId, moduleName: fixture.moduleName }, fixture.question, [], harness.search, comparisonConfig,
    async () => { rewrites++; return [] },
  )
  return routeReport('standard', result, harness.queries.length, rewrites, performance.now() - started, fixture)
}

async function runAgentic(fixture: ResearchFixture, limits?: AdaptiveResearchOptions['limits']): Promise<RouteReport> {
  const harness = harnessSearch(fixture.passages, fixture.answers)
  let calls = 0
  const options: AdaptiveResearchOptions = {
    moduleIds: fixture.moduleIds,
    modules: fixture.modules,
    assess: async input => fixture.assess(structuredClone(input), ++calls),
    ...(limits ? { limits } : {}),
  }
  const started = performance.now()
  const result = await researchOperation(
    { courseId, moduleName: fixture.moduleName }, fixture.question, [], harness.search, comparisonConfig, undefined, options,
  )
  return routeReport('agentic', result, harness.queries.length, 0, performance.now() - started, fixture)
}

const finish = (coverage: ResearchAssessment['coverage'], supportingPassageIds: string[] = [], supportingModuleIds: string[] = []): ResearchAssessment =>
  ({ coverage, supportingPassageIds, supportingModuleIds, conflictingPassageIds: [], next: { type: 'finish' } })

const partial = (next: ResearchAssessment['next'], supportingPassageIds: string[] = []): ResearchAssessment =>
  ({ coverage: 'partial', supportingPassageIds, supportingModuleIds: [], conflictingPassageIds: [], next })

export const researchFixtures: readonly ResearchFixture[] = [
  {
    id: 'simple-return',
    kind: 'simple',
    question: 'Why does a function return a value?',
    moduleName: 'Functions',
    moduleIds: ['functions'],
    modules: [],
    passages: [passage('p-return', 'functions', 'A function returns a value to the code that called it.')],
    answers: { 'Why does a function return a value?': ['p-return'] },
    expected: ['p-return'],
    assess: input => finish('sufficient', input.passages.map(item => item.id)),
  },
  {
    id: 'multi-part-loop-index',
    kind: 'multi-part',
    question: 'How do loops and indices work together?',
    moduleName: 'Loops',
    moduleIds: ['loops'],
    modules: [],
    passages: [
      passage('p-loop', 'loops', 'A loop repeats a block of work.'),
      passage('p-index', 'loops', 'An index identifies one value in a list.'),
    ],
    answers: { 'How do loops and indices work together?': ['p-loop'], 'index value': ['p-index'] },
    expected: ['p-loop', 'p-index'],
    assess: (input) => {
      const complete = input.passages.some(item => item.id === 'p-index')
      return complete
        ? finish('sufficient', input.passages.map(item => item.id))
        : partial({ type: 'search', queries: ['index value'] }, input.passages.map(item => item.id))
    },
  },
  {
    id: 'prerequisite-counter',
    kind: 'prerequisite-gap',
    question: 'Why does this loop need a counter?',
    moduleName: 'Loops',
    moduleIds: ['loops', 'variables'],
    modules: [{ id: 'variables', title: 'Variables', text: 'A counter is a variable whose value changes each pass.' }],
    passages: [passage('p-repeat', 'loops', 'A loop repeats a block of work.')],
    answers: { 'Why does this loop need a counter?': ['p-repeat'] },
    expected: [],
    assess: (input) => {
      const read = input.moduleContents.some(item => item.id === 'variables')
      return read
        ? finish('sufficient', [], ['variables'])
        : partial({ type: 'module', moduleIds: ['variables'] })
    },
  },
  {
    id: 'conflicting-output',
    kind: 'conflicting',
    question: 'Does this program print before or after it reads input?',
    moduleName: 'Programs',
    moduleIds: ['programs'],
    modules: [],
    passages: [
      passage('p-before', 'programs', 'A program prints before it reads input.'),
      passage('p-after', 'programs', 'A program reads input before it prints.'),
    ],
    answers: { 'Does this program print before or after it reads input?': ['p-before', 'p-after'] },
    expected: ['p-before', 'p-after'],
    assess: input => ({
      coverage: 'conflicting', supportingPassageIds: [], supportingModuleIds: [],
      conflictingPassageIds: input.passages.map(item => item.id), next: { type: 'finish' },
    }),
  },
  {
    id: 'insufficient-ordering',
    kind: 'insufficient-evidence',
    question: 'What is the exact print order of this program?',
    moduleName: 'Programs',
    moduleIds: ['programs'],
    modules: [],
    passages: [passage('p-vague', 'programs', 'Programs are read top to bottom in most cases.')],
    answers: { 'What is the exact print order of this program?': ['p-vague'], 'state the exact order': ['p-vague'] },
    expected: [],
    assess: (_input, call) => call === 1
      ? partial({ type: 'search', queries: ['state the exact order'] })
      : partial({ type: 'finish' }),
  },
]

function stepsOf(trace: ResearchTrace | undefined): string[] {
  return (trace?.steps ?? []).map((step) => {
    if (step.kind === 'search') return `search:${step.query}`
    if (step.kind === 'module') return `module:${step.moduleId}`
    return `assessment:${step.coverage}->${step.next}`
  })
}

async function traceCase(id: string, fixture: ResearchFixture, options: { search?: PassageSearch, limits?: AdaptiveResearchOptions['limits'] } = {}): Promise<TraceCase> {
  const harness = harnessSearch(fixture.passages, fixture.answers)
  let calls = 0
  const result = await researchOperation(
    { courseId, moduleName: fixture.moduleName }, fixture.question, [], options.search ?? harness.search, comparisonConfig, undefined, {
      moduleIds: fixture.moduleIds,
      modules: fixture.modules,
      assess: async input => fixture.assess(structuredClone(input), ++calls),
      ...(options.limits ? { limits: options.limits } : {}),
    },
  )
  const trace = result.adaptive!
  return {
    id,
    stopReason: trace.stopReason,
    coverage: trace.coverage,
    ...(trace.failureStage ? { failureStage: trace.failureStage } : {}),
    calls: { searchQueries: trace.searchQueries, toolCalls: trace.toolCalls, assessments: trace.assessments },
    steps: [...stepsOf(trace), `handed:${result.passages.map(item => item.id).join(',') || 'none'}`],
  }
}

async function collectTraces(fixtures: readonly ResearchFixture[]): Promise<TraceCase[]> {
  const byId = new Map(fixtures.map(fixture => [fixture.id, fixture]))
  const unauthorized: ResearchFixture = {
    id: 'unauthorized-module',
    kind: 'simple',
    question: 'Explain the locked material.',
    moduleName: 'Loops',
    moduleIds: ['loops'],
    modules: [],
    passages: [passage('p-secret', 'variables', 'SECRET_LOCKED locked material.')],
    answers: { 'Explain the locked material.': ['p-secret'] },
    expected: [],
    assess: () => partial({ type: 'module', moduleIds: ['variables'] }),
  }
  const exhausted: ResearchFixture = {
    id: 'budget-exhausted',
    kind: 'insufficient-evidence',
    question: 'Keep looking for an answer.',
    moduleName: 'Loops',
    moduleIds: ['loops'],
    modules: [],
    passages: [passage('p-weak', 'loops', 'Weak evidence.')],
    answers: { 'Keep looking for an answer.': ['p-weak'], 'look again': ['p-weak'], 'look once more': ['p-weak'] },
    expected: [],
    assess: (_input, call) => partial({ type: 'search', queries: [call === 1 ? 'look again' : 'look once more'] }),
  }
  const restricted: ResearchFixture = {
    id: 'restricted-passage',
    kind: 'simple',
    question: 'Explain the restricted material.',
    moduleName: 'Loops',
    moduleIds: ['loops'],
    modules: [],
    passages: [passage('p-restricted', 'loops', 'SECRET_RESTRICTED private material.', { visible: false })],
    answers: { 'Explain the restricted material.': ['p-restricted'] },
    expected: [],
    assess: input => finish('sufficient', input.passages.map(item => item.id)),
  }
  const invented: ResearchFixture = {
    id: 'invented-support',
    kind: 'simple',
    question: 'Explain the real material.',
    moduleName: 'Loops',
    moduleIds: ['loops'],
    modules: [],
    passages: [passage('p-real', 'loops', 'Public material.')],
    answers: { 'Explain the real material.': ['p-real'] },
    expected: [],
    assess: () => finish('sufficient', ['invented']),
  }
  const timeout: ResearchFixture = {
    id: 'assessment-timeout',
    kind: 'simple',
    question: 'Explain the timeout.',
    moduleName: 'Loops',
    moduleIds: ['loops'],
    modules: [],
    passages: [passage('p-slow', 'loops', 'Slow evidence.')],
    answers: { 'Explain the timeout.': ['p-slow'] },
    expected: [],
    assess: () => new Promise(() => {}),
  }
  const unreadable = harnessSearch([], {})
  const failingSearch: PassageSearch = { ...unreadable.search, async search() { throw new Error('index unavailable') } }
  return [
    await traceCase('evidence-dependent', byId.get('multi-part-loop-index')!),
    await traceCase('prerequisite-module-read', byId.get('prerequisite-counter')!),
    await traceCase('unauthorized-action', unauthorized),
    await traceCase('restricted-passage', restricted),
    await traceCase('invented-support', invented),
    await traceCase('budget-exhausted', exhausted),
    await traceCase('query-ceiling', exhausted, { limits: { queries: 1 } }),
    await traceCase('assessment-ceiling', exhausted, { limits: { assessments: 1 } }),
    await traceCase('tool-ceiling', byId.get('prerequisite-counter')!, { limits: { tools: 1 } }),
    await traceCase('search-failure', byId.get('simple-return')!, { search: failingSearch }),
    await traceCase('assessment-timeout', timeout, { limits: { milliseconds: 25 } }),
  ]
}

// Each budget is reduced on its own, so a budget stop names which ceiling the class needed.
async function sweep(fixtures: readonly ResearchFixture[]): Promise<LimitSweepRow[]> {
  const rows: LimitSweepRow[] = []
  for (const fixture of fixtures) {
    rows.push({
      fixture: fixture.id,
      defaultStop: (await runAgentic(fixture)).stopReason,
      oneRound: (await runAgentic(fixture, { rounds: 1 })).stopReason,
      oneQuery: (await runAgentic(fixture, { queries: 1 })).stopReason,
      oneAssessment: (await runAgentic(fixture, { assessments: 1 })).stopReason,
      oneTool: (await runAgentic(fixture, { tools: 1 })).stopReason,
    })
  }
  return rows
}

export async function runResearchComparison(): Promise<ComparisonReport> {
  const fixtures: FixtureReport[] = []
  for (const fixture of researchFixtures) {
    fixtures.push({ id: fixture.id, kind: fixture.kind, question: fixture.question, standard: await runStandard(fixture), agentic: await runAgentic(fixture) })
  }
  return {
    source: 'scripted',
    note: 'Deterministic scripted search and assessments. No language model is called, so this measures the research workflow, its guards and its budgets, not real teaching quality, relevance judgment or token use.',
    fixtures,
    traces: await collectTraces(researchFixtures),
    limits: { defaults: comparisonLimits, assessmentMaxOutputTokens, sweep: await sweep(researchFixtures) },
  }
}

export function baselineProjection(report: ComparisonReport): unknown {
  const strip = ({ latencyMs: _latency, ...rest }: RouteReport) => rest
  return {
    ...report,
    fixtures: report.fixtures.map(fixture => ({
      ...fixture, standard: strip(fixture.standard), agentic: strip(fixture.agentic),
    })),
  }
}

export function markdownReport(report: ComparisonReport): string {
  const lines = [
    '# Standard vs Agentic research comparison', '',
    `${report.fixtures.length} question classes, ${report.fixtures.length * 2} scripted research runs. ${report.note}`, '',
    'Token counts are zero because no model call happens. Latency is wall-clock for the scripted run and is not part of the retained baseline.', '',
    '| Question class | Route | Stop | Coverage | Delivered | Expected hit | Calls (q/t/a/r) | Latency | Tokens |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ]
  for (const fixture of report.fixtures) {
    for (const route of [fixture.standard, fixture.agentic]) {
      lines.push(`| ${fixture.kind} | ${route.mode} / ${route.route} | ${route.stopReason ?? 'n/a'} | ${route.coverage ?? 'n/a'} | ${route.delivered.join(', ') || 'none'} | ${route.relevance.hit.join(', ') || 'none'} | ${route.calls.searchQueries}/${route.calls.toolCalls}/${route.calls.assessments}/${route.calls.rewrites} | ${route.latencyMs.toFixed(1)} ms | ${route.tokens.input}/${route.tokens.output} |`)
    }
  }
  lines.push('', '## Trace cases', '', '| Case | Stop | Coverage | Calls (q/t/a) | Steps |', '| --- | --- | --- | --- | --- |')
  for (const trace of report.traces) {
    lines.push(`| ${trace.id} | ${trace.stopReason}${trace.failureStage ? ` (${trace.failureStage})` : ''} | ${trace.coverage} | ${trace.calls.searchQueries}/${trace.calls.toolCalls}/${trace.calls.assessments} | ${trace.steps.join(' &rarr; ')} |`)
  }
  lines.push('', '## Budget sweep', '',
    `Defaults: ${report.limits.defaults.rounds} rounds, ${report.limits.defaults.queries} queries, ${report.limits.defaults.tools} tools, ${report.limits.defaults.assessments} assessments, ${report.limits.defaults.milliseconds} ms, ${report.limits.assessmentMaxOutputTokens} assessment output tokens.`, '',
    '| Fixture | Default stop | One round | One query | One assessment | One tool |', '| --- | --- | --- | --- | --- | --- |')
  for (const row of report.limits.sweep) {
    lines.push(`| ${row.fixture} | ${row.defaultStop ?? 'n/a'} | ${row.oneRound ?? 'n/a'} | ${row.oneQuery ?? 'n/a'} | ${row.oneAssessment ?? 'n/a'} | ${row.oneTool ?? 'n/a'} |`)
  }
  return `${lines.join('\n')}\n`
}
