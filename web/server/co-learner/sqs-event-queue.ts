import {
  GetQueueAttributesCommand,
  SendMessageCommand,
  SQSClient,
  StartMessageMoveTaskCommand,
} from '@aws-sdk/client-sqs'
import type { EventQueue } from './learning-event'

// The Learning event queue on SQS (ADR 0025). The server's IAM user may send to the queue, read
// both queues' attributes and start a redrive from the dead-letter queue; nothing else.
export function createSqsEventQueue(options: {
  region: string
  queueUrl: string
  deadLetterQueueUrl: string
  deadLetterQueueArn: string
  client?: SQSClient
}): EventQueue {
  const client = options.client ?? new SQSClient({ region: options.region })

  async function attributes(queueUrl: string, names: ('ApproximateNumberOfMessages' | 'ApproximateNumberOfMessagesNotVisible')[]) {
    const result = await client.send(new GetQueueAttributesCommand({ QueueUrl: queueUrl, AttributeNames: names }))
    return result.Attributes ?? {}
  }

  return {
    async send(event) {
      await client.send(new SendMessageCommand({ QueueUrl: options.queueUrl, MessageBody: JSON.stringify(event) }))
    },
    async stats() {
      const [queue, dead] = await Promise.all([
        attributes(options.queueUrl, ['ApproximateNumberOfMessages', 'ApproximateNumberOfMessagesNotVisible']),
        attributes(options.deadLetterQueueUrl, ['ApproximateNumberOfMessages']),
      ])
      return {
        depth: Number(queue.ApproximateNumberOfMessages ?? 0) + Number(queue.ApproximateNumberOfMessagesNotVisible ?? 0),
        // SQS gives the oldest message's age through CloudWatch only, which the alarm watches; the
        // admin page reads it from there when available (see Spec 08), else shows none.
        oldestAgeSeconds: null,
        deadLetters: Number(dead.ApproximateNumberOfMessages ?? 0),
      }
    },
    async redrive() {
      // With no destination SQS moves the messages back to the queue they came from.
      await client.send(new StartMessageMoveTaskCommand({ SourceArn: options.deadLetterQueueArn }))
    },
  }
}
