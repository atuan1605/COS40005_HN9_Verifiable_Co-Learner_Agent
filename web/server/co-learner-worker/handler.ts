import { createClient } from '@supabase/supabase-js'
import { processLearningEvents } from '../turn/process-learning-events'
import { createProductionTurn } from '../turn/production-turn'

// The SQS event the Lambda receives, as much of it as the worker reads.
interface SqsEvent {
  Records: { messageId: string, body: string }[]
}

// The `colearner-worker` Lambda (ADR 0025): a thin wrapper around processLearningEvents. A body
// that is not JSON fails like any other unreadable event; failed items go back to SQS as batch
// item failures, so only they are delivered again.
export async function handler(event: SqsEvent): Promise<{ batchItemFailures: { itemIdentifier: string }[] }> {
  const env = process.env
  const connection = { url: env.SUPABASE_URL ?? '', secretKey: env.SUPABASE_SECRET_KEY ?? '' }
  const source = createProductionTurn({
    connection,
    // The worker is trusted server code with no signed-in student, so it reads conversations with
    // the secret key; every read still names the event's student.
    reader: createClient(connection.url, connection.secretKey, { auth: { persistSession: false, autoRefreshToken: false } }),
    model: { provider: 'real', apiKey: env.MODEL_API_KEY ?? '', baseUrl: env.MODEL_BASE_URL ?? '', modelName: env.MODEL_NAME ?? '' },
    production: true,
    verifyShield: env.VERIFY_SHIELD,
    // The worker is sent no Submission to run and no reply to follow: it only analyses.
    sandbox: { functionName: '', region: '', image: '' },
    deferAfterReply() {
      throw new Error('The Co-learner worker has no reply to defer work after.')
    },
  })

  const queued = event.Records.map(record => ({ messageId: record.messageId, body: parsed(record.body) }))
  const { failed } = await processLearningEvents(queued, source)
  return { batchItemFailures: failed.map(itemIdentifier => ({ itemIdentifier })) }
}

function parsed(body: string): unknown {
  try {
    return JSON.parse(body)
  }
  catch {
    return null
  }
}
