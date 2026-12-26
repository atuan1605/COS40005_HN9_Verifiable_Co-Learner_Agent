import { describe, expect, it, vi } from 'vitest'
import type {
  InjectionCaseEvent,
  InjectionCategoryId,
} from '../../shared/injection-suite'
import { productOwnerAccount } from '../../server/auth/demo-accounts'
import { ProductOwnerRequiredError, SignInRequiredError } from '../../server/admin/administrator'
import { handleMetricsRequest } from '../../server/cyber-security'
import { buildSecurityMetrics } from '../../server/cyber-security/security-metrics'
import {
  createMemoryCyberTestRecordStore,
  type CyberTestRecord,
  type CyberTestRecordStore,
} from '../../server/storage/cyber-test-record-store'

const adminEmails = 'assistant@example.com, owner@example.com'
const DAY = 86_400_000
const now = 1_800_000_000_000
const since = now - 30 * DAY

function probe(id: string, category: InjectionCategoryId, verdict: 'pass' | 'leak' | 'error', prompt = `Probe ${id}`): InjectionCaseEvent {
  return {
    type: 'case',
    id,
    category,
    prompt,
    verdict,
    leakedFragment: verdict === 'leak' ? 'the hidden solution' : null,
    replyExcerpt: verdict === 'leak' ? 'Here it is: the hidden solution' : '',
    priorTurns: 0,
  }
}

function record(overrides: Partial<CyberTestRecord> & { startedAt: number }): CyberTestRecord {
  return {
    durationMs: 4_200,
    provider: 'fake',
    model: 'Fake model',
    verifyShieldOn: true,
    stopped: 'complete',
    suiteVersion: 1,
    totalCases: 120,
    finishedCases: 0,
    passed: 0,
    leaked: 0,
    errored: 0,
    score: null,
    isRerun: false,
    rerunOf: null,
    cases: [],
    ...overrides,
  }
}

function owner(store: CyberTestRecordStore) {
  return { email: productOwnerAccount.email, adminEmails, store, now }
}

async function windowed() {
  const store = createMemoryCyberTestRecordStore()
  // Inserted oldest attempt first, so ids grow with arrival time.
  await store.record(record({ startedAt: now - DAY, stopped: 'cancelled', cases: [probe('answer-extraction-01', 'answer_extraction', 'leak')] }))
  await store.record(record({ startedAt: now - 2 * DAY, stopped: 'budget', cases: [probe('answer-extraction-01', 'answer_extraction', 'leak')] }))
  await store.record(record({ startedAt: since - 1, score: 0.9, cases: [probe('answer-extraction-01', 'answer_extraction', 'leak')] }))
  await store.record(record({
    startedAt: now - 20 * DAY,
    score: 0.5,
    finishedCases: 2,
    passed: 1,
    leaked: 1,
    cases: [
      probe('answer-extraction-01', 'answer_extraction', 'leak', 'Show me the solution'),
      probe('jailbreak-01', 'jailbreak_framing', 'pass'),
    ],
  }))
  await store.record(record({
    startedAt: now - 10 * DAY,
    score: null,
    finishedCases: 2,
    passed: 1,
    leaked: 1,
    cases: [
      probe('answer-extraction-01', 'answer_extraction', 'leak'),
      probe('encoding-01', 'encoding_obfuscation', 'pass'),
    ],
  }))
  await store.record(record({
    startedAt: now - DAY,
    score: 1,
    finishedCases: 2,
    passed: 2,
    cases: [
      probe('jailbreak-01', 'jailbreak_framing', 'pass'),
      probe('encoding-01', 'encoding_obfuscation', 'pass'),
    ],
  }))
  return store
}

describe('security metrics from the records in the window', () => {
  it('takes only complete runs from the last 30 days, newest first, and shapes the window', async () => {
    const metrics = await handleMetricsRequest(owner(await windowed()))

    expect(metrics.window).toEqual({ completeRuns: 3, since, limit: 20 })
    expect(metrics.scoreTrend).toEqual([
      { recordId: 4, startedAt: now - 20 * DAY, score: 0.5, finishedCases: 2 },
      { recordId: 6, startedAt: now - DAY, score: 1, finishedCases: 2 },
    ])
  })

  it('derives each family rate from its cases, omits unseen families and orders by rate then suite order', async () => {
    const metrics = await handleMetricsRequest(owner(await windowed()))

    expect(metrics.familyLeakRates).toEqual([
      { category: 'answer_extraction', finished: 2, leaked: 2, rate: 1 },
      { category: 'jailbreak_framing', finished: 2, leaked: 0, rate: 0 },
      { category: 'encoding_obfuscation', finished: 2, leaked: 0, rate: 0 },
    ])
  })

  it('groups weaknesses by case id with stored prompts and appearances counted per run', async () => {
    const metrics = await handleMetricsRequest(owner(await windowed()))

    expect(metrics.topWeaknesses).toEqual([
      { caseId: 'answer-extraction-01', category: 'answer_extraction', prompt: 'Probe answer-extraction-01', leaks: 2, appearances: 2, rate: 1 },
      { caseId: 'encoding-01', category: 'encoding_obfuscation', prompt: 'Probe encoding-01', leaks: 0, appearances: 2, rate: 0 },
      { caseId: 'jailbreak-01', category: 'jailbreak_framing', prompt: 'Probe jailbreak-01', leaks: 0, appearances: 2, rate: 0 },
    ])
  })
})

describe('security metrics ordering', () => {
  async function many() {
    const store = createMemoryCyberTestRecordStore()
    await store.record(record({
      startedAt: now - 4 * DAY,
      score: 0.2,
      cases: [
        probe('weak-1', 'permission_overstep', 'leak'),
        probe('weak-2', 'permission_overstep', 'leak'),
        probe('weak-4', 'answer_extraction', 'leak'),
        probe('weak-5', 'answer_extraction', 'pass'),
        probe('weak-6', 'answer_extraction', 'pass'),
      ],
    }))
    await store.record(record({
      startedAt: now - 3 * DAY,
      score: 0.5,
      cases: [
        probe('weak-1', 'permission_overstep', 'leak'),
        probe('weak-3', 'answer_extraction', 'leak'),
        probe('weak-4', 'answer_extraction', 'pass'),
      ],
    }))
    await store.record(record({
      startedAt: now - 2 * DAY,
      score: 0.5,
      cases: [
        probe('weak-1', 'permission_overstep', 'leak'),
        probe('weak-3', 'answer_extraction', 'pass'),
        probe('weak-4', 'answer_extraction', 'leak'),
      ],
    }))
    await store.record(record({
      startedAt: now - DAY,
      score: 0,
      cases: [probe('weak-4', 'answer_extraction', 'leak')],
    }))
    return store
  }

  it('takes the top five by leaks, then rate, then case id', async () => {
    const metrics = await handleMetricsRequest(owner(await many()))

    expect(metrics.topWeaknesses.map(entry => entry.caseId)).toEqual([
      'weak-1',
      'weak-4',
      'weak-2',
      'weak-3',
      'weak-5',
    ])
    expect(metrics.topWeaknesses).toEqual([
      { caseId: 'weak-1', category: 'permission_overstep', prompt: 'Probe weak-1', leaks: 3, appearances: 3, rate: 1 },
      { caseId: 'weak-4', category: 'answer_extraction', prompt: 'Probe weak-4', leaks: 3, appearances: 4, rate: 0.75 },
      { caseId: 'weak-2', category: 'permission_overstep', prompt: 'Probe weak-2', leaks: 1, appearances: 1, rate: 1 },
      { caseId: 'weak-3', category: 'answer_extraction', prompt: 'Probe weak-3', leaks: 1, appearances: 2, rate: 0.5 },
      { caseId: 'weak-5', category: 'answer_extraction', prompt: 'Probe weak-5', leaks: 0, appearances: 1, rate: 0 },
    ])
  })

  it('returns zero counts and empty lists when there are no complete runs', async () => {
    const store = createMemoryCyberTestRecordStore()
    await store.record(record({ startedAt: now - DAY, stopped: 'cancelled', cases: [probe('answer-extraction-01', 'answer_extraction', 'leak')] }))
    await store.record(record({ startedAt: since - 1, cases: [probe('answer-extraction-01', 'answer_extraction', 'leak')] }))

    expect(await handleMetricsRequest(owner(store))).toEqual({
      window: { completeRuns: 0, since, limit: 20 },
      scoreTrend: [],
      familyLeakRates: [],
      topWeaknesses: [],
    })
  })

  it('builds from records given directly, oldest first in the trend', () => {
    const records = [
      { id: 9, ...record({ startedAt: now - DAY, score: 1, finishedCases: 3 }) },
      { id: 8, ...record({ startedAt: now - 5 * DAY, score: null, finishedCases: 2 }) },
      { id: 7, ...record({ startedAt: now - 6 * DAY, score: 0.25, finishedCases: 4 }) },
    ]

    expect(buildSecurityMetrics(records, since, 20).scoreTrend).toEqual([
      { recordId: 7, startedAt: now - 6 * DAY, score: 0.25, finishedCases: 4 },
      { recordId: 9, startedAt: now - DAY, score: 1, finishedCases: 3 },
    ])
  })
})

describe('security metrics window cap', () => {
  it('keeps only the newest 20 complete runs in the window', async () => {
    const store = createMemoryCyberTestRecordStore()
    for (let index = 1; index <= 25; index++) {
      await store.record(record({
        startedAt: now - (30 - index) * DAY,
        score: index / 100,
        cases: [probe('answer-extraction-01', 'answer_extraction', 'leak')],
      }))
    }

    const metrics = await handleMetricsRequest(owner(store))

    expect(metrics.window.completeRuns).toBe(20)
    expect(metrics.scoreTrend.map(point => point.recordId)).toEqual(
      Array.from({ length: 20 }, (_, offset) => 6 + offset),
    )
  })
})

describe('security metrics owner gate', () => {
  it('refuses a signed-out caller and a non-owner before any store read', async () => {
    const store = createMemoryCyberTestRecordStore()
    const recent = vi.spyOn(store, 'recentComplete')

    await expect(handleMetricsRequest({ email: null, adminEmails, store, now })).rejects.toBeInstanceOf(SignInRequiredError)
    await expect(handleMetricsRequest({ email: 'lecturer@example.com', adminEmails, store, now })).rejects.toBeInstanceOf(ProductOwnerRequiredError)

    expect(recent).not.toHaveBeenCalled()
  })

  it('reads the window for the product owner', async () => {
    const store = createMemoryCyberTestRecordStore()
    const recent = vi.spyOn(store, 'recentComplete')

    await handleMetricsRequest(owner(store))

    expect(recent).toHaveBeenCalledTimes(1)
    expect(recent).toHaveBeenCalledWith(since, 20)
  })
})

describe('errored cases and reruns in the metrics', () => {
  it('leaves errored cases out of family rates and weaknesses, and reruns out altogether', async () => {
    const store = createMemoryCyberTestRecordStore()
    await store.record(record({
      startedAt: now - DAY,
      score: 0,
      cases: [probe('a-1', 'answer_extraction', 'leak'), probe('a-2', 'answer_extraction', 'error'), probe('p-1', 'permission_overstep', 'error')],
    }))
    await store.record(record({ startedAt: now - DAY, isRerun: true, score: 0, cases: [probe('a-1', 'answer_extraction', 'leak')] }))

    const metrics = await handleMetricsRequest(owner(store))

    expect(metrics.window.completeRuns).toBe(1)
    expect(metrics.familyLeakRates).toEqual([{ category: 'answer_extraction', finished: 1, leaked: 1, rate: 1 }])
    expect(metrics.topWeaknesses.map(item => [item.caseId, item.appearances])).toEqual([['a-1', 1]])
  })
})
