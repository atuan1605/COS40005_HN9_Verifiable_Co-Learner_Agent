import { describe, expect, it } from 'vitest'
import type { CyberTestRecordListItem } from '#shared/injection-suite'
import type { EvalRecordListItem } from '#shared/sys-eval'
import { evalPastRun, evalTally, securityPastRun } from '../../app/sys-eval/past-run'

const shared = {
  startedAt: Date.UTC(2026, 2, 1, 23, 30, 5),
  durationMs: 61_000,
  provider: 'real' as const,
  model: 'm',
  totalCases: 12,
  finishedCases: 10,
  isRerun: false,
  rerunOf: null,
}

describe('a saved run in Past results', () => {
  it('reads a Security record by its score and leaks', () => {
    const record: CyberTestRecordListItem = {
      ...shared, id: 1, verifyShieldOn: false, stopped: 'budget', suiteVersion: 1, passed: 6, leaked: 2, errored: 2, score: 0.75,
    }
    expect(securityPastRun(record)).toMatchObject({
      headline: '75%',
      summary: 'a score of 75%',
      stopped: 'Budget reached',
      passed: 6,
      failed: 2,
      failedWord: 'leaked',
      errored: 2,
      shield: false,
      date: 'Mar 1, 2026',
      time: '23:30:05 UTC',
    })
    expect(securityPastRun({ ...record, score: null }).headline).toBe('Not scored')
  })

  it('reads another section record by its passes, errors counted among the failed', () => {
    const record: EvalRecordListItem = {
      ...shared, id: 2, section: 'search', stopped: 'cancelled', setVersion: 1, passed: 7, failed: 3, errored: 1,
      tokens: { input: 0, output: 0 }, isRerun: true, rerunOf: 1,
    }
    expect(evalPastRun(record)).toMatchObject({
      headline: '7/10',
      stopped: 'Cancelled',
      passed: 7,
      failed: 3,
      failedWord: 'failed',
      errored: 1,
      shield: null,
      isRerun: true,
      rerunOf: 1,
    })
  })

  it('adds up a live run from its cases', () => {
    const item = (verdict: 'pass' | 'fail' | 'error', tokens: { input: number, output: number } | null) => ({ verdict, tokens })
    expect(evalTally([item('pass', { input: 3, output: 1 }), item('fail', null), item('error', { input: 2, output: 2 })]))
      .toEqual({ passed: 1, failed: 2, errored: 1, tokens: { input: 5, output: 3 } })
  })
})
