import { parseLearningEvent, type CoLearner } from '../co-learner'
import type { ConversationStore } from '../storage/conversation-store'
import { analyseLearningEvent, type TurnOptions } from './handle-turn'

// One queued message: its queue id and its body as sent.
export interface QueuedLearningEvent {
  messageId: string
  body: unknown
}

export interface LearningEventDependencies {
  store: ConversationStore
  options: TurnOptions
  // The Co-learner for one student, built on the saved model settings. Absent, `options.coLearner`
  // analyses every event.
  coLearnerFor?: (studentId: string) => Promise<CoLearner>
}

// The one entry point for queued Learning events: the Lambda handler, the tests and the benchmark
// all call it (ADR 0025). Each event is analysed on its own, so one failure does not hold up the
// others. It returns the queue ids that failed, which SQS delivers again and, after three
// receives, moves to the dead-letter queue. An event this server cannot read, such as an unknown
// schema version, fails the same way. A model timeout or a blocked analysis is a recorded
// outcome, not a failure, so it is never delivered again.
export async function processLearningEvents(
  events: readonly QueuedLearningEvent[],
  deps: LearningEventDependencies,
): Promise<{ failed: string[] }> {
  const settled = await Promise.allSettled(events.map(async (queued) => {
    const event = parseLearningEvent(queued.body)
    if (!event) throw new Error('The Learning event cannot be read by this server.')
    const options = deps.coLearnerFor ? { ...deps.options, coLearner: await deps.coLearnerFor(event.studentId) } : deps.options
    await analyseLearningEvent(event, deps.store, options)
  }))
  const failed = settled.flatMap((result, index) => {
    if (result.status === 'fulfilled') return []
    const message = result.reason instanceof Error ? result.reason.message : String(result.reason)
    console.error(`Could not process Learning event ${events[index]!.messageId}: ${message}`)
    return [events[index]!.messageId]
  })
  return { failed }
}
