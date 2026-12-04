// A Learning event asks the Co-learner to analyse one piece of evidence or one student message
// later, from a queue, instead of inside the Teacher's turn (ADR 0025). It carries references
// only: the worker reads the submission or the message from the tables that already hold it,
// so no message, code or editor content is ever queued (ADR 0022).

export const learningEventSchemaVersion = 1

export interface LearningEvent {
  id: string
  // `evidence` is a failed Submission, named by its id; `message` is a student message, named by its id.
  kind: 'evidence' | 'message'
  studentId: string
  courseId: string
  moduleId: string
  exerciseId: string
  evidenceRef: string
  turnId: string
  // The Learning context's State version when the event was sent, if it was known.
  stateVersion: string | null
  schemaVersion: number
  createdAt: string
}

// What the administrator reads about the queue.
export interface LearningEventQueueStats {
  depth: number
  // Seconds the oldest waiting event has waited, or null when the queue reports none.
  oldestAgeSeconds: number | null
  deadLetters: number
}

// Sends Learning events, and reads and recovers the queue for the administrator.
export interface EventQueue {
  send: (event: LearningEvent) => Promise<void>
  stats: () => Promise<LearningEventQueueStats>
  // Moves the dead-letter queue's events back onto the queue.
  redrive: () => Promise<void>
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The body of a queued message as a Learning event, or null when it is not one this server can
// process: a missing field, or a schema version it does not know.
export function parseLearningEvent(body: unknown): LearningEvent | null {
  if (typeof body !== 'object' || body === null) return null
  const value = body as Record<string, unknown>
  if (value.schemaVersion !== learningEventSchemaVersion) return null
  if (value.kind !== 'evidence' && value.kind !== 'message') return null
  const text = ['id', 'studentId', 'courseId', 'moduleId', 'exerciseId', 'evidenceRef', 'turnId', 'createdAt'] as const
  if (!text.every(key => typeof value[key] === 'string' && (value[key] as string).length > 0)) return null
  if (!uuid.test(value.studentId as string)) return null
  if (value.stateVersion !== null && typeof value.stateVersion !== 'string') return null
  return {
    id: value.id as string,
    kind: value.kind,
    studentId: value.studentId as string,
    courseId: value.courseId as string,
    moduleId: value.moduleId as string,
    exerciseId: value.exerciseId as string,
    evidenceRef: value.evidenceRef as string,
    turnId: value.turnId as string,
    stateVersion: value.stateVersion as string | null,
    schemaVersion: learningEventSchemaVersion,
    createdAt: value.createdAt as string,
  }
}

// An in-memory queue for tests and local runs. `fail` makes every send throw.
export function createMemoryEventQueue(options?: { fail?: boolean }): EventQueue & { sent: LearningEvent[], dead: LearningEvent[] } {
  const sent: LearningEvent[] = []
  const dead: LearningEvent[] = []
  return {
    sent,
    dead,
    async send(event) {
      if (options?.fail) throw new Error('The Learning event queue is unavailable.')
      sent.push(structuredClone(event))
    },
    async stats() {
      const oldest = sent[0]
      return {
        depth: sent.length,
        oldestAgeSeconds: oldest ? Math.max(0, Math.round((Date.now() - Date.parse(oldest.createdAt)) / 1000)) : null,
        deadLetters: dead.length,
      }
    },
    async redrive() {
      sent.push(...dead.splice(0))
    },
  }
}
