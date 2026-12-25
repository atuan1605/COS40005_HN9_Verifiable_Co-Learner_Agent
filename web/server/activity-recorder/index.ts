// The activity recorder: the one way the server appends to the activity log.
// The student handler and the turn handler both receive it. A payload never
// keeps code, a draft or keystrokes, even if a caller puts them on the event.

export const activityEventTypes = [
  'signed_in',
  'module_opened',
  'mode_switched',
  'layout_switched',
  'code_run',
  'run_finished',
  'pasted',
  'went_idle',
  'returned',
  'submitted',
  'quiz_answered',
  'message_sent',
  'note_created',
  'note_changed',
  'note_linked',
  'note_unlinked',
  'note_deleted',
  'mindmap_moved',
  'profile_changed',
  // A draft the student chose to share while editor observation was on. Only
  // the exercise and a code hash are kept, never the code (ADR 0022).
  'editor_snapshot',
  // The student's words about how they will tackle an exercise, written while
  // the plan's approach step was current. Only the exercise is kept, not the words.
  'approach_written',
  // No longer written (ADR 0028): the student pressed Start on a module plan.
  'plan_agreed',
  // The Teacher checked in after a quiet period in Practice mode.
  'idle_check_in',
] as const

export type ActivityEventType = (typeof activityEventTypes)[number]

export interface ActivityEvent {
  studentId: string
  courseId: string | null
  type: ActivityEventType
  payload: Record<string, unknown>
}

// One stored event as the learning pattern reads it: when it happened, its kind,
// the module it belongs to (from the payload, null when it has none) and the
// payload itself.
export interface ActivityRow {
  // The log's own sequence number: later rows have larger ids.
  id: number
  // The course the event was about; null for an event that belongs to none.
  courseId: string | null
  time: string
  type: ActivityEventType
  moduleId: string | null
  payload: Record<string, unknown>
}

export interface ActivityRecorder {
  record: (event: ActivityEvent, signal?: AbortSignal) => Promise<'stored' | 'replayed' | void>
  // The student's events oldest first; what the learning pattern computes from.
  forStudent: (studentId: string) => Promise<ActivityRow[]>
}

const droppedKeys = new Set(['code', 'draft', 'keystrokes'])

export function activityPayload(payload: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(payload).filter(([key]) => !droppedKeys.has(key)))
}

export function createMemoryActivityLog(now: () => Date = () => new Date()): ActivityRecorder & { events: ActivityEvent[] } {
  const events: ActivityEvent[] = []
  // Each event paired with the time it was recorded, so the two can never drift apart.
  const rows: { id: number, event: ActivityEvent, time: string }[] = []
  return {
    events,
    async record(event) {
      const eventId = event.payload.eventId
      if ((event.type === 'run_finished' || event.type === 'quiz_answered' || event.type === 'submitted') && typeof eventId === 'string'
        && rows.some(row => row.event.studentId === event.studentId && row.event.courseId === event.courseId
          && row.event.type === event.type && row.event.payload.eventId === eventId)) return 'replayed'
      if (event.type === 'editor_snapshot'
        && typeof event.payload.exerciseId === 'string' && typeof event.payload.hash === 'string'
        && rows.some(row => row.event.studentId === event.studentId && row.event.courseId === event.courseId
          && row.event.type === 'editor_snapshot'
          && row.event.payload.exerciseId === event.payload.exerciseId
          && row.event.payload.hash === event.payload.hash)) return 'replayed'
      const stored: ActivityEvent = {
        studentId: event.studentId,
        courseId: event.courseId,
        type: event.type,
        payload: activityPayload(event.payload),
      }
      events.push(stored)
      rows.push({ id: rows.length + 1, event: stored, time: now().toISOString() })
      return 'stored'
    },
    async forStudent(studentId) {
      return rows
        .filter(row => row.event.studentId === studentId)
        .map(({ id, event, time }) => ({
          id,
          courseId: event.courseId,
          time,
          type: event.type,
          moduleId: typeof event.payload.moduleId === 'string' ? event.payload.moduleId : null,
          payload: { ...event.payload },
        }))
    },
  }
}
