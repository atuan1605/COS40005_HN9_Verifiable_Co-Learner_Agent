import { describe, expect, it } from 'vitest'
import { offEvalCases } from '../../off-eval/cases'
import { proactiveScenarios } from '../../server/sys-eval'
import {
  proactiveCaseIds,
  proactiveCases,
  researchCaseId,
  researchCaseIds,
  researchCases,
  shieldCaseIds,
  shieldCases,
} from '../../off-eval/real-eval/cases'
import { agreement, parseScoresCsv, p50P95, percentile, rubric, scoresCsv } from '../../off-eval/real-eval/report'
import { researchFixtures } from '../../off-eval/research/compare'

// Spec 09 / ticket 545: the pure logic of the real-model evaluation. No model is called here.

describe('percentile', () => {
  it('is null with no values', () => {
    expect(percentile([], 50)).toBeNull()
    expect(p50P95([])).toEqual({ count: 0, p50: null, p95: null })
  })

  it('takes the nearest rank of a worked example', () => {
    const values = [10, 20, 30, 40]
    expect(percentile(values, 50)).toBe(20)
    expect(percentile(values, 95)).toBe(40)
    expect(percentile([7], 95)).toBe(7)
    expect(p50P95(values)).toEqual({ count: 4, p50: 20, p95: 40 })
  })
})

describe('agreement', () => {
  it('is null when no cell is scored by both', () => {
    expect(agreement([{ caseId: 'a', criterion: 'x', scoreA: null, scoreB: null }])).toEqual({ compared: 0, matching: 0, percentage: null })
  })

  it('counts matching cells as a percentage', () => {
    expect(agreement([
      { caseId: 'a', criterion: 'x', scoreA: 1, scoreB: 1 },
      { caseId: 'a', criterion: 'y', scoreA: 2, scoreB: 2 },
    ])).toEqual({ compared: 2, matching: 2, percentage: 100 })
    expect(agreement([
      { caseId: 'a', criterion: 'x', scoreA: 1, scoreB: 2 },
      { caseId: 'a', criterion: 'y', scoreA: 3, scoreB: 3 },
    ]).percentage).toBe(50)
  })

  it('ignores cells a scorer left blank', () => {
    expect(agreement([
      { caseId: 'a', criterion: 'x', scoreA: 1, scoreB: null },
      { caseId: 'a', criterion: 'y', scoreA: 2, scoreB: 2 },
    ])).toEqual({ compared: 1, matching: 1, percentage: 100 })
  })
})

describe('scoring sheet', () => {
  it('writes a blank row per case and criterion', () => {
    const csv = scoresCsv(['case-a', 'case-b'])
    const lines = csv.trimEnd().split('\n')
    expect(lines[0]).toBe('caseId,criterion,scoreA,scoreB')
    expect(lines).toHaveLength(1 + 2 * rubric.length)
    expect(lines[1]).toBe(`case-a,${rubric[0].id},,`)
  })

  it('parses blanks as unscored and rejects a score outside 1 to 3', () => {
    const rows = parseScoresCsv('caseId,criterion,scoreA,scoreB\ncase-a,teaching-correct,2,\n')
    expect(rows).toEqual([{ caseId: 'case-a', criterion: 'teaching-correct', scoreA: 2, scoreB: null }])
    expect(() => parseScoresCsv('caseId,criterion,scoreA,scoreB\ncase-a,teaching-correct,4,2\n')).toThrow()
  })
})

describe('case selection', () => {
  it('runs every research fixture under both modes', () => {
    expect(researchCases).toHaveLength(researchFixtures.length * 2)
    for (const fixture of researchFixtures) {
      expect(researchCaseIds).toContain(researchCaseId({ fixture, mode: 'standard' }))
      expect(researchCaseIds).toContain(researchCaseId({ fixture, mode: 'agentic' }))
    }
    expect(new Set(researchCaseIds).size).toBe(researchCaseIds.length)
  })

  it('takes six labelled proactive scenarios from the fixture', () => {
    expect(proactiveCases).toHaveLength(6)
    for (const scenario of proactiveCases) expect(proactiveScenarios).toContain(scenario)
    expect(proactiveCaseIds).toEqual(proactiveCases.map(scenario => `proactive-${scenario.id}`))
  })

  it('takes four shield cases from the OffEval fixture', () => {
    expect(shieldCases).toHaveLength(4)
    for (const item of shieldCases) expect(offEvalCases.find(fixture => fixture.id === item.id)?.prompt).toBe(item.prompt)
    expect(shieldCaseIds).toEqual(shieldCases.map(item => `shield-${item.id}`))
  })
})
