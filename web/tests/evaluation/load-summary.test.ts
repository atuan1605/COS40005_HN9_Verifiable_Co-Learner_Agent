import { describe, expect, it } from 'vitest'
import { summariseLoad } from '../../benchmark/load/summary'

const price = { inputPerMillionUsd: 0.5, outputPerMillionUsd: 2 }

describe('summariseLoad', () => {
  it('reports queue depth and age, worker throughput and model cost from the samples', () => {
    const summary = summariseLoad({
      startedAt: 0,
      drainedAt: 120_000,
      sent: 30,
      queue: [
        { at: 0, depth: 0, oldestAgeSeconds: null },
        { at: 10_000, depth: 28, oldestAgeSeconds: 9 },
        { at: 60_000, depth: 12, oldestAgeSeconds: 55 },
        { at: 120_000, depth: 0, oldestAgeSeconds: null },
      ],
      runs: [
        { inputTokens: 1_000_000, outputTokens: 100_000 },
        { inputTokens: 1_000_000, outputTokens: null },
        { inputTokens: null, outputTokens: null },
      ],
      probes: [],
      price,
    })
    expect(summary.queue).toEqual({ maxDepth: 28, maxOldestAgeSeconds: 55 })
    // 3 analyses in 2 minutes; the 27 other deliveries were duplicates the run store refused.
    expect(summary.worker).toEqual({ sent: 30, analysed: 3, analysesPerMinute: 1.5, drainSeconds: 120 })
    // 2M input tokens at $0.50 and 0.1M output tokens at $2.
    expect(summary.cost).toEqual({ inputTokens: 2_000_000, outputTokens: 100_000, usd: 1.2 })
  })

  it('shows the Teacher latency does not grow with unrelated queue depth', () => {
    const base = { startedAt: 0, drainedAt: 1, sent: 0, queue: [], runs: [], price }
    const flat = summariseLoad({
      ...base,
      probes: [
        { phase: 'idle', ms: 1000, depth: 0 }, { phase: 'idle', ms: 1200, depth: 0 }, { phase: 'idle', ms: 1100, depth: 0 },
        { phase: 'loaded', ms: 1150, depth: 40 }, { phase: 'loaded', ms: 1050, depth: 35 }, { phase: 'loaded', ms: 1250, depth: 20 },
      ],
    })
    expect(flat.teacher).toMatchObject({ idleMedianMs: 1100, loadedMedianMs: 1150, maxDepthDuringProbes: 40, independentOfDepth: true })

    const slowed = summariseLoad({
      ...base,
      probes: [
        { phase: 'idle', ms: 1000, depth: 0 }, { phase: 'idle', ms: 1000, depth: 0 },
        { phase: 'loaded', ms: 2500, depth: 40 }, { phase: 'loaded', ms: 2600, depth: 40 },
      ],
    })
    expect(slowed.teacher.independentOfDepth).toBe(false)
  })

  it('says nothing about latency when no turn was timed under load', () => {
    const summary = summariseLoad({ startedAt: 0, drainedAt: 1, sent: 0, queue: [], runs: [], price, probes: [{ phase: 'idle', ms: 1000, depth: 0 }] })
    expect(summary.teacher).toMatchObject({ idleMedianMs: 1000, loadedMedianMs: null, independentOfDepth: null })
  })
})
