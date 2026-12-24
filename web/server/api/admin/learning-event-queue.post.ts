import { adminRoute } from '../../admin/admin-route'
import { handleLearningEventQueue } from '../../admin/learning-event-queue'
import { configuredLearningEventQueue } from '../../turn/learning-event-queue'

export default adminRoute(({ caller, body, config }) => handleLearningEventQueue({
  ...caller,
  queue: configuredLearningEventQueue({
    sandboxRegion: config.sandboxRegion,
    learningEventQueueUrl: config.learningEventQueueUrl,
    learningEventDeadLetterQueueUrl: config.learningEventDeadLetterQueueUrl,
    learningEventDeadLetterQueueArn: config.learningEventDeadLetterQueueArn,
  }) ?? null,
  body,
}))
