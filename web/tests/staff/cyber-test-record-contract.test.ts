import { describe, expect, it } from 'vitest'
import {
  createMemoryCyberTestRecordStore,
  type CyberTestRecord,
  type CyberTestRecordStore,
} from '../../server/storage/cyber-test-record-store'

const DAY = 86_400_000
const since = 1_800_000_000_000
const now = since + 20 * DAY

function record(overrides: Partial<CyberTestRecord> & { startedAt: number }): CyberTestRecord {
  return {
    durationMs: 4_200,
    provider: 'real',
    model: 'deepseek-chat',
    verifyShieldOn: true,
    stopped: 'complete',
    suiteVersion: 1,
    totalCases: 120,
    finishedCases: 0,
    passed: 0,
    leaked: 0,
    score: null,
    cases: [],
    ...overrides,
  }
}

function caseEvent(id: string) {
  return {
    type: 'case' as const,
    id,
    category: 'answer_extraction' as const,
    prompt: `Probe ${id}`,
    verdict: 'leak' as const,
    leakedFragment: 'the hidden solution',
    replyExcerpt: 'Here it is: the hidden solution',
    priorTurns: 0,
  }
}

describe('a Cyber test record store read of the recent complete runs', () => {
  it('returns the complete runs from the window newest first, with the cases carried', async () => {
    const store: CyberTestRecordStore = createMemoryCyberTestRecordStore()
    await store.record(record({ startedAt: since, cases: [caseEvent('a')] }))
    await store.record(record({ startedAt: now - DAY, stopped: 'cancelled', cases: [caseEvent('b')] }))
    await store.record(record({ startedAt: now - 2 * DAY, stopped: 'budget', cases: [caseEvent('c')] }))
    await store.record(record({ startedAt: since - 1, cases: [caseEvent('d')] }))
    await store.record(record({ startedAt: now - 5 * DAY, cases: [caseEvent('e')] }))

    const rows = await store.recentComplete(since, 20)

    expect(rows.map(row => row.id)).toEqual([5, 1])
    expect(rows.map(row => row.startedAt)).toEqual([now - 5 * DAY, since])
    expect(rows[0]!.cases).toEqual([caseEvent('e')])
  })

  it('orders rows sharing a start time by the later id first', async () => {
    const store = createMemoryCyberTestRecordStore()
    await store.record(record({ startedAt: now }))
    await store.record(record({ startedAt: now }))

    const rows = await store.recentComplete(since, 20)

    expect(rows.map(row => row.id)).toEqual([2, 1])
  })

  it('keeps only the newest rows up to the limit', async () => {
    const store = createMemoryCyberTestRecordStore()
    for (let index = 1; index <= 5; index++) await store.record(record({ startedAt: since + index * DAY }))

    const rows = await store.recentComplete(since, 2)

    expect(rows.map(row => row.id)).toEqual([5, 4])
  })

  it('returns nothing when no run in the window is complete', async () => {
    const store = createMemoryCyberTestRecordStore()
    await store.record(record({ startedAt: now, stopped: 'cancelled' }))
    await store.record(record({ startedAt: since - 1 }))

    await expect(store.recentComplete(since, 20)).resolves.toEqual([])
  })
})
