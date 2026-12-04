// The five measurements of a load run against the deployed Learning event queue and worker
// (Spec 08, #537): queue depth and age, worker throughput, Teacher turn latency and model cost.

export interface QueueSample {
  at: number
  depth: number
  oldestAgeSeconds: number | null
}

// A Co-learner run the worker stored during the load run; null tokens when the model reported none.
export interface RunSample {
  inputTokens: number | null
  outputTokens: number | null
}

// One timed Teacher turn: before any load (`idle`) or while the queue holds unrelated events.
export interface TeacherProbe {
  phase: 'idle' | 'loaded'
  ms: number
  depth: number
}

export interface ModelPrice {
  inputPerMillionUsd: number
  outputPerMillionUsd: number
}

export interface LoadSamples {
  startedAt: number
  drainedAt: number
  sent: number
  queue: QueueSample[]
  runs: RunSample[]
  probes: TeacherProbe[]
  price: ModelPrice
}

// A loaded median within a quarter of the idle median, plus 250 ms of network noise, counts as not
// growing with the queue.
const latencyTolerance = { ratio: 1.25, ms: 250 }

export function summariseLoad(samples: LoadSamples) {
  const ages = samples.queue.flatMap(sample => sample.oldestAgeSeconds === null ? [] : [sample.oldestAgeSeconds])
  const drainSeconds = (samples.drainedAt - samples.startedAt) / 1000
  const inputTokens = sum(samples.runs.map(run => run.inputTokens ?? 0))
  const outputTokens = sum(samples.runs.map(run => run.outputTokens ?? 0))
  const idle = samples.probes.filter(probe => probe.phase === 'idle')
  const loaded = samples.probes.filter(probe => probe.phase === 'loaded')
  const idleMedianMs = median(idle.map(probe => probe.ms))
  const loadedMedianMs = median(loaded.map(probe => probe.ms))
  return {
    queue: {
      maxDepth: Math.max(0, ...samples.queue.map(sample => sample.depth)),
      maxOldestAgeSeconds: ages.length ? Math.max(...ages) : null,
    },
    worker: {
      sent: samples.sent,
      analysed: samples.runs.length,
      analysesPerMinute: drainSeconds > 0 ? round(samples.runs.length / (drainSeconds / 60)) : 0,
      drainSeconds,
    },
    teacher: {
      idleMedianMs,
      loadedMedianMs,
      loadedMaxMs: loaded.length ? Math.max(...loaded.map(probe => probe.ms)) : null,
      maxDepthDuringProbes: Math.max(0, ...loaded.map(probe => probe.depth)),
      // Null when a side has no timed turn, so nothing was measured.
      independentOfDepth: idleMedianMs === null || loadedMedianMs === null
        ? null
        : loadedMedianMs <= idleMedianMs * latencyTolerance.ratio + latencyTolerance.ms,
    },
    cost: {
      inputTokens,
      outputTokens,
      usd: round(inputTokens / 1e6 * samples.price.inputPerMillionUsd + outputTokens / 1e6 * samples.price.outputPerMillionUsd, 4),
    },
  }
}

export type LoadSummary = ReturnType<typeof summariseLoad>

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

function median(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

function round(value: number, places = 2): number {
  const factor = 10 ** places
  return Math.round(value * factor) / factor
}
