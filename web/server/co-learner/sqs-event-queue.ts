import {
  GetQueueAttributesCommand,
  SendMessageCommand,
  SQSClient,
  StartMessageMoveTaskCommand,
} from '@aws-sdk/client-sqs'
import { CloudWatchClient, GetMetricDataCommand } from '@aws-sdk/client-cloudwatch'
import type { EventQueue } from './learning-event'

// The Learning event queue on SQS (ADR 0025). The server's IAM user may send to the queue, read
// both queues' attributes, read the queue's metrics and redrive the dead-letter queue; nothing else.
export function createSqsEventQueue(options: {
  region: string
  queueUrl: string
  deadLetterQueueUrl: string
  deadLetterQueueArn: string
  client?: SQSClient
  metrics?: CloudWatchClient
  now?: () => Date
}): EventQueue {
  const client = options.client ?? new SQSClient({ region: options.region })
  const metrics = options.metrics ?? new CloudWatchClient({ region: options.region })
  const queueName = options.queueUrl.split('/').at(-1) ?? ''

  // SQS reports the oldest message's age only to CloudWatch, once a minute; the latest of the
  // last fifteen minutes is read, or null when there is none yet.
  async function oldestAgeSeconds(): Promise<number | null> {
    const end = options.now?.() ?? new Date()
    const result = await metrics.send(new GetMetricDataCommand({
      StartTime: new Date(end.getTime() - 15 * 60_000),
      EndTime: end,
      ScanBy: 'TimestampDescending',
      MetricDataQueries: [{
        Id: 'oldest',
        MetricStat: {
          Metric: { Namespace: 'AWS/SQS', MetricName: 'ApproximateAgeOfOldestMessage', Dimensions: [{ Name: 'QueueName', Value: queueName }] },
          Period: 60,
          Stat: 'Maximum',
        },
      }],
    }))
    const latest = result.MetricDataResults?.[0]?.Values?.[0]
    return typeof latest === 'number' ? latest : null
  }

  async function attributes(queueUrl: string, names: ('ApproximateNumberOfMessages' | 'ApproximateNumberOfMessagesNotVisible')[]) {
    const result = await client.send(new GetQueueAttributesCommand({ QueueUrl: queueUrl, AttributeNames: names }))
    return result.Attributes ?? {}
  }

  return {
    async send(event) {
      await client.send(new SendMessageCommand({ QueueUrl: options.queueUrl, MessageBody: JSON.stringify(event) }))
    },
    async stats() {
      const [queue, dead, oldest] = await Promise.all([
        attributes(options.queueUrl, ['ApproximateNumberOfMessages', 'ApproximateNumberOfMessagesNotVisible']),
        attributes(options.deadLetterQueueUrl, ['ApproximateNumberOfMessages']),
        oldestAgeSeconds(),
      ])
      return {
        depth: Number(queue.ApproximateNumberOfMessages ?? 0) + Number(queue.ApproximateNumberOfMessagesNotVisible ?? 0),
        oldestAgeSeconds: oldest,
        deadLetters: Number(dead.ApproximateNumberOfMessages ?? 0),
      }
    },
    async redrive() {
      // With no destination SQS moves the messages back to the queue they came from.
      await client.send(new StartMessageMoveTaskCommand({ SourceArn: options.deadLetterQueueArn }))
    },
  }
}
