import type { AdminLearningEventQueue } from '../../shared/admin'
import type { EventQueue } from '../co-learner'
import { AdminRequestError, requestFields, requireProductOwner, type AdministratorCaller } from './administrator'

const notConfigured = 'No Learning event queue is configured.'

// The Learning event queue (ADR 0025): its depth, oldest age and dead letters, and the redrive of
// the dead letters. `queue` is null when the server is configured with none.
export async function handleLearningEventQueue(
  request: AdministratorCaller & { queue: EventQueue | null, body: unknown },
): Promise<AdminLearningEventQueue> {
  requireProductOwner(request)
  const { queue } = request
  if (requestFields(request.body).event === 'redrive') {
    if (!queue) throw new AdminRequestError(notConfigured)
    await queue.redrive()
  }
  if (!queue) return { learningEventQueue: null, learningEventQueueMessage: notConfigured }
  try {
    return { learningEventQueue: await queue.stats(), learningEventQueueMessage: null }
  }
  catch (cause) {
    console.error(`Could not read the Learning event queue: ${cause instanceof Error ? cause.message : String(cause)}`)
    return { learningEventQueue: null, learningEventQueueMessage: 'The Learning event queue could not be read.' }
  }
}
