import type { KnowledgeTraceActivity, ReviewEvent } from '../../shared/staff-review'
import { hintRung, materialsStretches } from '../learning-pattern'
import type { DecisionRecord } from '../storage/decision-log'
import type { ReviewConversation, StoredMistakeRecord } from '../storage/staff-review-store'
import { largePasteCharacters } from './review-signals'

// The student's records in the course, already read for one Knowledge Tracing.
export interface TraceActivityRecords {
  events: readonly ReviewEvent[]
  decisions: readonly Pick<DecisionRecord, 'time' | 'moduleId' | 'ruledMove'>[]
  mistakes: readonly StoredMistakeRecord[]
  conversations: readonly ReviewConversation[]
}

// One module's activity split by the step times: entry i holds what happened after step i-1's time
// up to and including step i's; the last entry, one past the steps, holds what came after the last.
export function traceActivity(
  records: TraceActivityRecords,
  module: { id: string, exerciseIds: readonly string[] },
  stepTimes: readonly string[],
): KnowledgeTraceActivity[] {
  const bounds = stepTimes.map(time => Date.parse(time))
  const windows = Array.from({ length: bounds.length + 1 }, (): KnowledgeTraceActivity =>
    ({ runs: [], hintRungs: [], materialsSeconds: 0, largePastes: [], mistakes: [], messageCount: 0 }))
  const windowOf = (time: string) => {
    const at = Date.parse(time)
    const index = bounds.findIndex(bound => at <= bound)
    return windows[index === -1 ? bounds.length : index]!
  }
  const byTime = <T>(items: readonly T[], time: (item: T) => string) =>
    [...items].sort((left, right) => Date.parse(time(left)) - Date.parse(time(right)))

  // A Run or paste names its module, or only its exercise; the exercise then places it.
  const inModule = (event: ReviewEvent) => {
    const moduleId = text(event.payload.moduleId)
    const exerciseId = text(event.payload.exerciseId)
    return moduleId !== null ? moduleId === module.id : exerciseId !== null && module.exerciseIds.includes(exerciseId)
  }
  for (const event of byTime(records.events, event => event.time)) {
    if (event.type === 'run_finished' && inModule(event)) {
      windowOf(event.time).runs.push({ exerciseId: text(event.payload.exerciseId), outcome: text(event.payload.outcome) })
    }
    const characters = typeof event.payload.characters === 'number' ? event.payload.characters : 0
    if (event.type === 'pasted' && inModule(event) && characters >= largePasteCharacters) {
      windowOf(event.time).largePastes.push({ exerciseId: text(event.payload.exerciseId), characters })
    }
  }

  for (const decision of byTime(records.decisions, decision => decision.time)) {
    const rung = decision.moduleId === module.id ? hintRung(decision.ruledMove) : null
    if (rung !== null) windowOf(decision.time).hintRungs.push(rung)
  }

  for (const record of byTime(records.mistakes, record => record.recordedAt)) {
    if (record.moduleId !== module.id) continue
    windowOf(record.recordedAt).mistakes.push({ errorKind: record.errorKind, exerciseId: record.exerciseId, questionId: record.questionId })
  }

  for (const conversation of records.conversations) {
    if (conversation.moduleId !== module.id) continue
    for (const message of conversation.messages) {
      if (message.time !== null) windowOf(message.time).messageCount += 1
    }
  }

  // A stretch on the materials is split at the step times it spans.
  const stretches = materialsStretches(records.events.map(event => ({ ...event, moduleId: text(event.payload.moduleId) })))
    .filter(stretch => stretch.moduleId === module.id)
  const edges = [-Infinity, ...bounds, Infinity]
  windows.forEach((window, index) => {
    const milliseconds = stretches.reduce((total, stretch) =>
      total + Math.max(0, Math.min(Date.parse(stretch.to), edges[index + 1]!) - Math.max(Date.parse(stretch.from), edges[index]!)), 0)
    window.materialsSeconds = Math.round(milliseconds / 1000)
  })
  return windows
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null
}
