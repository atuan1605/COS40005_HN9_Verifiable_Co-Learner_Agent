import type { SupabaseClient } from '@supabase/supabase-js'
import { agentsAndCoLearnerForTurn } from '../agents'
import { currentCodeVersion } from '../code-version'
import { defaultCourseId } from '../course'
import type { ModelSettings } from '../language-model'
import { createSupabasePassageSearch } from '../passage-search'
import { createSubmissionSandbox } from '../sandbox'
import { createSupabaseActivityLog } from '../storage/supabase-activity-log'
import { createSupabaseAsyncCoLearnerSetting } from '../storage/supabase-async-co-learner-setting'
import { createSupabaseConversationStore } from '../storage/supabase-conversation-store'
import { createSupabaseCourseStore } from '../storage/supabase-course-store'
import { createSupabaseCoLearnerAllowance, createSupabaseDailyTurnAllowance } from '../storage/supabase-daily-turn-allowance'
import { createSupabaseDecisionLogStore } from '../storage/supabase-decision-log'
import { createSupabaseEvidenceStore } from '../storage/supabase-evidence-store'
import { createSupabaseInterviewStore } from '../storage/supabase-interview-store'
import { createSupabaseLearningPlanStore } from '../storage/supabase-learning-plan-store'
import { createSupabaseLearningStateSourceStore } from '../storage/supabase-learning-state-source-store'
import { createSupabaseMasteryStore } from '../storage/supabase-mastery-store'
import { createSupabaseMistakeAnalysisStore } from '../storage/supabase-mistake-analysis-store'
import { createSupabaseModelSettingsStore } from '../storage/supabase-model-settings-store'
import { createSupabaseProfileStore } from '../storage/supabase-profile-store'
import { createSupabaseQuizAnswerStore } from '../storage/supabase-quiz-answer-store'
import { createSupabaseStudySuggestionStore } from '../storage/supabase-study-suggestion-store'
import { createSupabaseSubmissionStore } from '../storage/supabase-submission-store'
import { createSupabaseTeacherRunLog } from '../storage/supabase-teacher-run-log'
import { createSupabaseUnlockStore } from '../storage/supabase-unlock-store'
import { createSupabaseVerifyShieldRuleStore } from '../storage/supabase-verify-shield-rule-store'
import { createSupabaseVerifyShieldStore } from '../storage/supabase-verify-shield-store'
import { ruleSettingsForTurn, verifyShieldForTurn } from '../verify-shield'
import { learningEventQueueFor, type LearningEventQueueConfig } from './learning-event-queue'
import type { TurnEnvironment, TurnSettings, TurnSource } from './turn-environment'

export interface ProductionTurnConfig {
  connection: { url: string, secretKey: string }
  // Reads the student's conversation: their own sign-in on the server, the secret key on the worker.
  reader: SupabaseClient
  // The environment's model, used until an administrator saves another.
  model: ModelSettings
  // Locks the model address as in production, whatever NODE_ENV says.
  production?: boolean
  // The environment's VerifyShield switch, used until an administrator saves one.
  verifyShield: string | undefined
  sandbox: { functionName: string, region: string, image: string }
  // Absent where nothing is sent to the queue, as on the worker that reads it.
  learningEventQueue?: LearningEventQueueConfig
  deferAfterReply: TurnEnvironment['deferAfterReply']
  settings?: TurnSettings
}

// The one place the Supabase stores of a turn are put together. The turn route and the Co-learner
// worker both use it, so they read and write the same records.
export function createProductionTurn(config: ProductionTurnConfig): TurnSource {
  const { connection } = config
  // Every student is enrolled in the one course there is, so every turn is about it. The stores of
  // student data read and write that course's rows only.
  const courseId = defaultCourseId
  const studentData = { ...connection, courseId }
  const environment: TurnEnvironment = {
    // The database sets the course history entry on insert. The commit is not in the database.
    codeVersion: currentCodeVersion(),
    ...config.settings,
    conversations: createSupabaseConversationStore({ ...studentData, reader: config.reader }),
    courses: createSupabaseCourseStore(connection),
    courseId,
    evidence: createSupabaseEvidenceStore(studentData),
    quizAnswers: createSupabaseQuizAnswerStore(studentData),
    unlocks: createSupabaseUnlockStore(studentData),
    mastery: createSupabaseMasteryStore(studentData),
    activity: createSupabaseActivityLog(connection),
    sandbox: createSubmissionSandbox(config.sandbox),
    submissions: createSupabaseSubmissionStore(studentData),
    plans: createSupabaseLearningPlanStore(studentData),
    studySuggestions: createSupabaseStudySuggestionStore(studentData),
    decisions: createSupabaseDecisionLogStore(studentData),
    profile: createSupabaseProfileStore(connection),
    interviews: createSupabaseInterviewStore(studentData),
    analysisRuns: createSupabaseMistakeAnalysisStore(connection),
    stateVersions: createSupabaseLearningStateSourceStore(connection),
    teacherRuns: createSupabaseTeacherRunLog(connection),
    // Both allowances are the student's for the Hanoi day, in every course.
    dailyTurns: createSupabaseDailyTurnAllowance(connection),
    coLearnerAllowance: createSupabaseCoLearnerAllowance(connection),
    // The Extra Materials index. Indexing on publish fills it.
    passageSearch: createSupabasePassageSearch(connection),
    deferAfterReply: config.deferAfterReply,
  }

  return {
    environment,
    async modelFor(studentId) {
      // The Teacher and the Co-learner are built from one read of the model settings row.
      const [built, verifyShieldOn, ruleSettings, learningEvents] = await Promise.all([
        agentsAndCoLearnerForTurn(createSupabaseModelSettingsStore(connection), config.model, {
          production: config.production,
          studentId,
          analysisRuns: environment.analysisRuns,
          submissions: environment.submissions,
        }),
        verifyShieldForTurn(createSupabaseVerifyShieldStore(connection), config.verifyShield),
        ruleSettingsForTurn(createSupabaseVerifyShieldRuleStore(connection)),
        config.learningEventQueue
          ? learningEventQueueFor(createSupabaseAsyncCoLearnerSetting(connection), config.learningEventQueue)
          : undefined,
      ])
      return { ...built, learningEvents, verifyShieldOn, ruleSettings }
    },
  }
}
