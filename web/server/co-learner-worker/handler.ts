import { createClient } from '@supabase/supabase-js'
import { createConfiguredCoLearner } from '../agents/configured-agents'
import { defaultCourseId } from '../course'
import { createSupabaseActivityLog } from '../storage/supabase-activity-log'
import { createSupabaseConversationStore } from '../storage/supabase-conversation-store'
import { createSupabaseCourseStore } from '../storage/supabase-course-store'
import { createSupabaseDecisionLogStore } from '../storage/supabase-decision-log'
import { createSupabaseEvidenceStore } from '../storage/supabase-evidence-store'
import { createSupabaseLearningPlanStore } from '../storage/supabase-learning-plan-store'
import { createSupabaseLearningStateSourceStore } from '../storage/supabase-learning-state-source-store'
import { createSupabaseMistakeAnalysisStore } from '../storage/supabase-mistake-analysis-store'
import { createSupabaseModelSettingsStore } from '../storage/supabase-model-settings-store'
import { createSupabaseProfileStore } from '../storage/supabase-profile-store'
import { createSupabaseQuizAnswerStore } from '../storage/supabase-quiz-answer-store'
import { createSupabaseSubmissionStore } from '../storage/supabase-submission-store'
import { createSupabaseUnlockStore } from '../storage/supabase-unlock-store'
import { currentCodeVersion } from '../code-version'
import { processLearningEvents } from '../turn/process-learning-events'
import type { TurnOptions } from '../turn/handle-turn'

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
  const courseId = defaultCourseId
  const studentData = { ...connection, courseId }
  const options: TurnOptions = {
    verifyShieldOn: true,
    decisions: createSupabaseDecisionLogStore(studentData),
    evidence: createSupabaseEvidenceStore(studentData),
    quizAnswers: createSupabaseQuizAnswerStore(studentData),
    unlocks: createSupabaseUnlockStore(studentData),
    courses: createSupabaseCourseStore(connection),
    courseId,
    activity: createSupabaseActivityLog(connection),
    profile: createSupabaseProfileStore(connection),
    submissions: createSupabaseSubmissionStore(studentData),
    analysisRuns: createSupabaseMistakeAnalysisStore(connection),
    stateVersions: createSupabaseLearningStateSourceStore(connection),
    plans: createSupabaseLearningPlanStore(studentData),
    codeVersion: currentCodeVersion(),
  }
  // The worker is trusted server code with no signed-in student, so it reads conversations with
  // the secret key; every read still names the event's student.
  const reader = createClient(connection.url, connection.secretKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const store = createSupabaseConversationStore({ ...studentData, reader })
  const settings = createSupabaseModelSettingsStore(connection)
  const fallback = { provider: 'real', apiKey: env.MODEL_API_KEY ?? '', baseUrl: env.MODEL_BASE_URL ?? '', modelName: env.MODEL_NAME ?? '' }

  const queued = event.Records.map(record => ({ messageId: record.messageId, body: parsed(record.body) }))
  const { failed } = await processLearningEvents(queued, {
    store,
    options,
    async coLearnerFor(studentId) {
      const coLearner = createConfiguredCoLearner((await settings.read()) ?? fallback, {
        production: true, studentId, analysisRuns: options.analysisRuns!, submissions: options.submissions,
      })
      if (!coLearner) throw new Error('The Co-learner could not be built from the model settings.')
      return coLearner
    },
  })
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
