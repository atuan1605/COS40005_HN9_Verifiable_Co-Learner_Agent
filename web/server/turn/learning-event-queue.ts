import { createSqsEventQueue, type EventQueue } from '../co-learner'
import type { AsyncCoLearnerSetting } from '../storage/async-co-learner-setting'

export interface LearningEventQueueConfig {
  sandboxRegion: string
  learningEventQueueUrl: string
  learningEventDeadLetterQueueUrl: string
  learningEventDeadLetterQueueArn: string
}

// The SQS Learning event queue, when the server is configured with one; otherwise undefined.
export function configuredLearningEventQueue(config: LearningEventQueueConfig): EventQueue | undefined {
  if (!config.learningEventQueueUrl) return undefined
  return createSqsEventQueue({
    region: config.sandboxRegion,
    queueUrl: config.learningEventQueueUrl,
    deadLetterQueueUrl: config.learningEventDeadLetterQueueUrl,
    deadLetterQueueArn: config.learningEventDeadLetterQueueArn,
  })
}

// The queue a turn sends to: only while the administrator's switch is on and a queue is
// configured. A setting that cannot be read counts as off, the synchronous path (ADR 0025).
export async function learningEventQueueFor(setting: AsyncCoLearnerSetting, config: LearningEventQueueConfig): Promise<EventQueue | undefined> {
  const queue = configuredLearningEventQueue(config)
  if (!queue) return undefined
  const on = await setting.read().catch(() => null)
  return on === true ? queue : undefined
}
