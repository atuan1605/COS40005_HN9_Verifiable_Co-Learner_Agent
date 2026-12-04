import { waitUntil } from '@vercel/functions'
import { sessionStudentId } from '../../shared/student-id'
import { createRequestClient } from '../../shared/supabase-server'
import { agentsAndCoLearnerForTurn, type Agents } from '../agents'
import { defaultCourseId } from '../course'
import { createSupabaseCourseStore } from '../storage/supabase-course-store'
import { createSupabaseConversationStore } from '../storage/supabase-conversation-store'
import { createSupabaseCoLearnerAllowance, createSupabaseDailyTurnAllowance } from '../storage/supabase-daily-turn-allowance'
import { createSupabaseDecisionLogStore } from '../storage/supabase-decision-log'
import { createSupabaseLearningPlanStore } from '../storage/supabase-learning-plan-store'
import { createSupabaseStudySuggestionStore } from '../storage/supabase-study-suggestion-store'
import { createSupabaseEvidenceStore } from '../storage/supabase-evidence-store'
import { createSupabaseMasteryStore } from '../storage/supabase-mastery-store'
import { createSupabaseQuizAnswerStore } from '../storage/supabase-quiz-answer-store'
import { createSupabaseModelSettingsStore } from '../storage/supabase-model-settings-store'
import { createSupabaseVerifyShieldStore } from '../storage/supabase-verify-shield-store'
import { createSupabaseUnlockStore } from '../storage/supabase-unlock-store'
import { verifyShieldForTurn } from '../verify-shield'
import { createSupabaseActivityLog } from '../storage/supabase-activity-log'
import { createSupabaseProfileStore } from '../storage/supabase-profile-store'
import { createSupabaseSubmissionStore } from '../storage/supabase-submission-store'
import { createSupabaseTeacherRunLog } from '../storage/supabase-teacher-run-log'
import { createSupabaseMistakeAnalysisStore } from '../storage/supabase-mistake-analysis-store'
import { createSupabaseLearningStateSourceStore } from '../storage/supabase-learning-state-source-store'
import { createSubmissionSandbox } from '../sandbox'
import { learningEventQueueFor } from '../turn/learning-event-queue'
import { createSupabaseAsyncCoLearnerSetting } from '../storage/supabase-async-co-learner-setting'
import { currentCodeVersion } from '../code-version'
import { afterResponse } from '../turn/after-response'
import { createLocalPassageSearch } from '../passage-search'
import { flagOnUnlessOff, handleTurn, streamTurn, UnknownExerciseError, type TurnOptions } from '../turn/handle-turn'

export default defineEventHandler(async (event) => {
  const studentId = await sessionStudentId(event)
  if (!studentId) {
    throw createError({ statusCode: 401, statusMessage: 'Sign in required' })
  }

  const config = useRuntimeConfig()
  const connection = {
    url: config.public.supabaseUrl,
    secretKey: config.supabaseSecretKey,
  }
  // Every student is enrolled in the one course there is in sprint 1, so every turn is about it.
  // The stores of student data read and write that course's rows only.
  const courseId = defaultCourseId
  const studentData = { ...connection, courseId }
  // The student's conversation is read through their own sign-in, not the secret key.
  const reader = createRequestClient(event, config.public.supabaseUrl, config.public.supabasePublishableKey)
  const store = createSupabaseConversationStore({ ...studentData, reader })
  const body = await readBody(event)
  const request = { sessionStudentId: studentId, body }
  // These turns do not call the model, so they can skip its settings.
  const navigation = isNavigationTurn(body)
  const options: TurnOptions = {
    verifyShieldOn: true,
    decisions: createSupabaseDecisionLogStore(studentData),
    // The 60 proposing turns, and the Co-learner's own calls, are the student's for the Hanoi day, in every course.
    dailyTurns: createSupabaseDailyTurnAllowance(connection),
    coLearnerAllowance: createSupabaseCoLearnerAllowance(connection),
    evidence: createSupabaseEvidenceStore(studentData),
    quizAnswers: createSupabaseQuizAnswerStore(studentData),
    unlocks: createSupabaseUnlockStore(studentData),
    mastery: createSupabaseMasteryStore(studentData),
    courses: createSupabaseCourseStore(connection),
    courseId,
    activity: createSupabaseActivityLog(connection),
    // Editor snapshots are refused unless the student turned observation on and
    // the server flag is on (ADR 0022).
    profile: createSupabaseProfileStore(connection),
    editorSnapshotsOn: flagOnUnlessOff(config.editorSnapshots),
    // Off ignores students' Teacher check-ins switch, restoring the plan-only check-in (Spec 06).
    teacherCheckInsOn: flagOnUnlessOff(config.teacherCheckIns),
    agenticResearch: ['on', 'true', '1'].includes(String(config.agenticResearch).trim().toLowerCase()) ? {} : undefined,
    submissions: createSupabaseSubmissionStore(studentData),
    analysisRuns: createSupabaseMistakeAnalysisStore(connection),
    stateVersions: createSupabaseLearningStateSourceStore(connection),
    teacherRuns: createSupabaseTeacherRunLog(connection),
    deferAfterReply(work: () => Promise<void>) {
      waitUntil(afterResponse(event.node.res, work).catch(() => {
        console.error('Could not finish background Co-learner analysis.')
      }))
    },
    plans: createSupabaseLearningPlanStore(studentData),
    studySuggestions: createSupabaseStudySuggestionStore(studentData),
    sandbox: createSubmissionSandbox({
      functionName: config.sandboxFunction,
      region: config.sandboxRegion,
      image: config.sandboxImage,
    }),
    // The database sets the course history entry on insert. The commit is not in the database.
    codeVersion: currentCodeVersion(),
    // The local supplementary corpus. With none ingested every search returns
    // nothing, so the Teacher answers as before.
    passageSearch: createLocalPassageSearch(),
  }
  // The Teacher and the Co-learner are built from one read of the model settings row.
  let agents: Agents | undefined
  if (!navigation) {
    const [built, verifyShieldOn, learningEvents] = await Promise.all([
      agentsAndCoLearnerForTurn(createSupabaseModelSettingsStore(connection), {
        provider: config.model,
        apiKey: config.modelApiKey,
        baseUrl: config.modelBaseUrl,
        modelName: config.modelName,
      }, {
        studentId,
        analysisRuns: options.analysisRuns,
        submissions: options.submissions,
      }),
      verifyShieldForTurn(
        createSupabaseVerifyShieldStore(connection),
        config.verifyShield,
      ),
      learningEventQueueFor(createSupabaseAsyncCoLearnerSetting(connection), {
        sandboxRegion: config.sandboxRegion,
        learningEventQueueUrl: config.learningEventQueueUrl,
        learningEventDeadLetterQueueUrl: config.learningEventDeadLetterQueueUrl,
        learningEventDeadLetterQueueArn: config.learningEventDeadLetterQueueArn,
      }),
    ])
    agents = built.agents
    options.coLearner = built.coLearner
    options.verifyShieldOn = verifyShieldOn
    options.learningEvents = learningEvents
  }

  try {
    if (!isStreamedTurn(body, getHeader(event, 'accept'))) return await handleTurn(request, store, agents, options)

    setResponseHeader(event, 'content-type', 'application/x-ndjson; charset=utf-8')
    setResponseHeader(event, 'cache-control', 'no-cache, no-transform')
    setResponseHeader(event, 'x-accel-buffering', 'no')
    const encoder = new TextEncoder()
    const turns = streamTurn(request, store, agents, options)
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const next = await turns.next()
          if (next.done) {
            controller.close()
            return
          }
          controller.enqueue(encoder.encode(`${JSON.stringify(next.value)}\n`))
        }
        catch (error) {
          controller.error(error)
        }
      },
    })
    return sendStream(event, stream)
  }
  catch (error) {
    if (error instanceof UnknownExerciseError) {
      throw createError({ statusCode: error.statusCode, statusMessage: error.message })
    }
    throw error
  }
})

function isStreamedTurn(input: unknown, accept: string | undefined): boolean {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && (input.event === 'message' || input.event === 'submission'
      || ((input.event === 'run_finished' || input.event === 'quiz_answer') && accept?.includes('application/x-ndjson') === true))
}

function isNavigationTurn(input: unknown): boolean {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && (input.event === 'select_module' || input.event === 'select_exercise' || input.event === 'preview_module' || input.event === 'plan_start' || input.event === 'dismiss_study_suggestion' || input.event === 'editor_snapshot')
}
