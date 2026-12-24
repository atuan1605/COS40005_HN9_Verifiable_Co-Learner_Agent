import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { beforeAll, expect, it } from 'vitest'
import { baselineProjection, markdownReport, researchFixtures, runResearchComparison, type ComparisonReport } from '../../benchmark/research/compare'

const directory = new URL('../../benchmark/research/', import.meta.url)
const baselineFile = new URL('baseline.json', directory)

let report: ComparisonReport

beforeAll(async () => {
  report = await runResearchComparison()
  const results = new URL('results/', directory)
  await mkdir(results, { recursive: true })
  await writeFile(new URL('latest.json', results), `${JSON.stringify(report, null, 2)}\n`)
  await writeFile(new URL('latest.md', results), markdownReport(report))
  console.log(`Wrote ${report.fixtures.length * 2} scripted research runs to ${fileURLToPath(results)}latest.{json,md}`)
})

async function baseline(): Promise<unknown> {
  return JSON.parse(await readFile(baselineFile, 'utf8'))
}

it('compares Standard and Agentic research on the same scripted questions', () => {
  expect(report.source).toBe('scripted')
  expect(report.fixtures.map(fixture => fixture.kind)).toEqual(['simple', 'multi-part', 'prerequisite-gap', 'conflicting', 'insufficient-evidence'])
  expect(report.fixtures).toHaveLength(researchFixtures.length)

  const byId = new Map(report.fixtures.map(fixture => [fixture.id, fixture]))
  const simple = byId.get('simple-return')!
  expect(simple.agentic).toMatchObject({
    mode: 'agentic', route: 'standard', stopReason: 'sufficient', coverage: 'sufficient', delivered: ['p-return'],
    calls: { searchQueries: 1, toolCalls: 1, assessments: 1, rewrites: 0 },
  })
  expect(simple.standard).toMatchObject({
    mode: 'standard', route: 'standard', stopReason: null, delivered: ['p-return'],
    calls: { searchQueries: 1, toolCalls: 0, assessments: 0, rewrites: 0 },
  })

  const multiPart = byId.get('multi-part-loop-index')!
  expect(multiPart.agentic).toMatchObject({
    mode: 'agentic', route: 'agentic', stopReason: 'sufficient', delivered: ['p-index', 'p-loop'],
    calls: { searchQueries: 2, toolCalls: 2, assessments: 2 },
  })
  expect(multiPart.agentic.relevance).toMatchObject({ expected: ['p-loop', 'p-index'], missed: [], extra: [] })
  expect(multiPart.agentic.relevance.hit).toHaveLength(2)
  expect(multiPart.standard.delivered).toEqual(['p-loop'])
  expect(multiPart.standard.relevance.missed).toEqual(['p-index'])

  const prerequisite = byId.get('prerequisite-counter')!
  expect(prerequisite.agentic).toMatchObject({ stopReason: 'sufficient', moduleIds: ['variables'], delivered: [] })
  expect(prerequisite.agentic.calls).toMatchObject({ searchQueries: 1, toolCalls: 2, assessments: 2 })
  expect(prerequisite.standard.moduleIds).toEqual([])

  const conflicting = byId.get('conflicting-output')!
  expect(conflicting.agentic).toMatchObject({ stopReason: 'conflicting', coverage: 'conflicting', delivered: [] })
  expect(conflicting.agentic.support).toEqual({ supporting: 0, conflicting: 2, uncertainty: true })
  expect(conflicting.standard.delivered).toEqual(['p-before', 'p-after'])

  const insufficient = byId.get('insufficient-ordering')!
  expect(insufficient.agentic).toMatchObject({ stopReason: 'insufficient', coverage: 'partial', delivered: [] })
  expect(insufficient.agentic.calls).toMatchObject({ searchQueries: 2, assessments: 2 })
  expect(insufficient.standard.delivered).toEqual(['p-vague'])

  for (const fixture of report.fixtures) {
    expect(fixture.agentic.tokens).toEqual({ input: 0, output: 0, source: 'scripted' })
    expect(fixture.agentic.latencyMs).toBeLessThan(10_000)
  }
})

it('shows evidence-dependent actions, early stop and every permission and budget guard in the trace', () => {
  const traces = new Map(report.traces.map(trace => [trace.id, trace]))

  const dependent = traces.get('evidence-dependent')!
  expect(dependent.stopReason).toBe('sufficient')
  expect(dependent.calls).toEqual({ searchQueries: 2, toolCalls: 2, assessments: 2 })
  expect(dependent.steps).toEqual([
    'search:How do loops and indices work together?',
    'assessment:partial->search',
    'search:index value',
    'assessment:sufficient->finish',
    'handed:p-index,p-loop',
  ])

  const prerequisite = traces.get('prerequisite-module-read')!
  expect(prerequisite.steps).toEqual([
    'search:Why does this loop need a counter?',
    'assessment:partial->module',
    'module:variables',
    'assessment:sufficient->finish',
    'handed:none',
  ])

  const unauthorized = traces.get('unauthorized-action')!
  expect(unauthorized).toMatchObject({ stopReason: 'invalid', coverage: 'insufficient', calls: { searchQueries: 1, toolCalls: 1, assessments: 1 } })
  expect(unauthorized.steps.at(-1)).toBe('handed:none')
  expect(JSON.stringify(unauthorized)).not.toContain('SECRET')

  const restricted = traces.get('restricted-passage')!
  expect(restricted).toMatchObject({ stopReason: 'invalid', calls: { searchQueries: 1, toolCalls: 1, assessments: 1 } })
  expect(restricted.steps.at(-1)).toBe('handed:none')
  expect(JSON.stringify(restricted)).not.toContain('SECRET')

  const invented = traces.get('invented-support')!
  expect(invented).toMatchObject({ stopReason: 'invalid', calls: { searchQueries: 1, toolCalls: 1, assessments: 1 } })
  expect(invented.steps.at(-1)).toBe('handed:none')

  const exhausted = traces.get('budget-exhausted')!
  expect(exhausted).toMatchObject({ stopReason: 'budget', calls: { searchQueries: 3, toolCalls: 3, assessments: 3 } })

  const queryCeiling = traces.get('query-ceiling')!
  expect(queryCeiling).toMatchObject({ stopReason: 'budget', calls: { searchQueries: 1, toolCalls: 1, assessments: 1 } })

  const assessmentCeiling = traces.get('assessment-ceiling')!
  expect(assessmentCeiling).toMatchObject({ stopReason: 'budget', calls: { searchQueries: 1, toolCalls: 1, assessments: 1 } })

  const toolCeiling = traces.get('tool-ceiling')!
  expect(toolCeiling).toMatchObject({ stopReason: 'budget', calls: { searchQueries: 1, toolCalls: 1, assessments: 1 } })

  const failed = traces.get('search-failure')!
  expect(failed).toMatchObject({ stopReason: 'failed', failureStage: 'search', calls: { searchQueries: 1, toolCalls: 1, assessments: 0 } })

  const timedOut = traces.get('assessment-timeout')!
  expect(timedOut).toMatchObject({ stopReason: 'timeout', calls: { toolCalls: 1, assessments: 1 } })
})

it('justifies the default budgets with a reduced-limit sweep', () => {
  const sweep = new Map(report.limits.sweep.map(row => [row.fixture, row]))
  expect(report.limits.defaults).toEqual({ rounds: 3, queries: 4, tools: 8, assessments: 3, milliseconds: 10_000 })
  expect(report.limits.assessmentMaxOutputTokens).toBe(512)

  expect(sweep.get('simple-return')).toMatchObject({
    defaultStop: 'sufficient', oneRound: 'sufficient', oneQuery: 'sufficient', oneAssessment: 'sufficient', oneTool: 'sufficient',
  })
  expect(sweep.get('conflicting-output')).toMatchObject({
    defaultStop: 'conflicting', oneRound: 'conflicting', oneQuery: 'conflicting', oneAssessment: 'conflicting', oneTool: 'conflicting',
  })
  expect(sweep.get('multi-part-loop-index')).toMatchObject({
    defaultStop: 'sufficient', oneRound: 'budget', oneQuery: 'budget', oneAssessment: 'budget', oneTool: 'budget',
  })
  expect(sweep.get('prerequisite-counter')).toMatchObject({
    defaultStop: 'sufficient', oneRound: 'budget', oneQuery: 'sufficient', oneAssessment: 'budget', oneTool: 'budget',
  })
  expect(sweep.get('insufficient-ordering')).toMatchObject({
    defaultStop: 'insufficient', oneRound: 'budget', oneQuery: 'budget', oneAssessment: 'budget', oneTool: 'budget',
  })
})

it('matches the retained baseline and records what it does not prove', async () => {
  const projection = baselineProjection(report)
  if (process.env.UPDATE_RESEARCH_BASELINE === '1') {
    await writeFile(baselineFile, `${JSON.stringify(projection, null, 2)}\n`)
  }
  else {
    expect(projection).toEqual(await baseline())
  }
  expect(report.note).toContain('not real teaching quality')
})
