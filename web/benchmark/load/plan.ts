import { learningEventSchemaVersion, type LearningEvent } from '../../server/co-learner'

// A stored Submission or student message the load test asks the deployed worker to analyse.
// Only its references are sent (ADR 0022).
export type LoadSource = Pick<LearningEvent, 'kind' | 'studentId' | 'courseId' | 'moduleId' | 'exerciseId' | 'evidenceRef' | 'createdAt'>

export interface LoadPlanOptions {
  // How many times each source is sent. Each copy is its own event and turn, as two turns sending
  // the same evidence would be; the run store's unique evidence key lets only one be recorded.
  copies: number
  seed: number
  now: Date
}

// The Learning events for one load run, shuffled so that SQS standard's out-of-order delivery is
// exercised from the first send.
export function planLoadEvents(sources: readonly LoadSource[], options: LoadPlanOptions): LearningEvent[] {
  const random = seeded(options.seed)
  return shuffled(sources.flatMap(source => Array.from({ length: options.copies }, () => ({
      id: uuidFrom(random),
      kind: source.kind,
      studentId: source.studentId,
      courseId: source.courseId,
      moduleId: source.moduleId,
      exerciseId: source.exerciseId,
      evidenceRef: source.evidenceRef,
      turnId: uuidFrom(random),
      stateVersion: null,
      schemaVersion: learningEventSchemaVersion,
      createdAt: options.now.toISOString(),
    }))), random)
}

// Fisher–Yates with the seeded generator.
function shuffled<T>(items: T[], random: () => number): T[] {
  for (let index = items.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1))
    ;[items[index], items[other]] = [items[other]!, items[index]!]
  }
  return items
}

// mulberry32: the same seed plans the same run.
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function uuidFrom(random: () => number): string {
  const hex = Array.from({ length: 32 }, () => Math.floor(random() * 16).toString(16))
  hex[12] = '4'
  hex[16] = (8 + Math.floor(random() * 4)).toString(16)
  const text = hex.join('')
  return `${text.slice(0, 8)}-${text.slice(8, 12)}-${text.slice(12, 16)}-${text.slice(16, 20)}-${text.slice(20)}`
}
