import type { ActivityRecorder } from '../activity-recorder'
import type { Agents, ResearchConfig, ResearchLimits } from '../agents'
import type { CoLearner, EventQueue } from '../co-learner'
import type { PassageSearch } from '../passage-search'
import type { Sandbox } from '../sandbox'
import type { ConversationStore } from '../storage/conversation-store'
import type { CourseStore } from '../storage/course-store'
import type { DailyPlanStore } from '../storage/daily-plan-store'
import type { DailyTurnAllowance } from '../storage/daily-turn-allowance'
import type { DecisionLogStore } from '../storage/decision-log'
import type { InterviewStore } from '../storage/interview-store'
import type { LearningStateSourceStore } from '../storage/learning-state-source-store'
import type { MistakeAnalysisStore } from '../storage/mistake-analysis-store'
import type { ProfileStore } from '../storage/profile-store'
import type { QuizAnswerStore } from '../storage/quiz-answer-store'
import type { StudySuggestionStore } from '../storage/study-suggestion-store'
import type { SubmissionStore } from '../storage/submission-store'
import type { TeacherRunStore } from '../storage/teacher-run-log'
import type { EvidenceStore, MasteryStore, UnlockStore } from '../student-model'
import type { ruleResponsePackage } from '../verify-shield'
import type { VerifyShieldRuleSettings } from '../../shared/verify-shield-rules'

// Everything a turn works with besides the language model: the stores it reads and writes, the
// sandbox, and a few settings. The turn route and the Co-learner worker get theirs from
// `createProductionTurn`; tests and the injection suite from `createMemoryTurnEnvironment`. A store
// is required, so neither side can leave one out unnoticed.
export interface TurnEnvironment extends TurnSettings {
  conversations: ConversationStore
  // Where the course is read from, once a turn, and which course.
  courses: CourseStore
  courseId: string
  evidence: EvidenceStore
  quizAnswers: QuizAnswerStore
  unlocks: UnlockStore
  // The stored copy of mastery (ADR 0008).
  mastery: MasteryStore
  // Append-only activity. The study suggestion and the learning pattern are read from it.
  activity: ActivityRecorder
  // Re-runs a submission's tests.
  sandbox: Sandbox
  // Keeps a submission's code, per-test results and outcome.
  submissions: SubmissionStore
  // One Daily plan per student and day; null where plans are not kept, and then none is made, so
  // the injection suite spends no model call on them.
  dailyPlans: DailyPlanStore | null
  // The study suggestions the student has dismissed.
  studySuggestions: StudySuggestionStore
  decisions: DecisionLogStore
  // Read before the Teacher writes anything: it is paused while an Interview is open (ADR 0027).
  interviews: Pick<InterviewStore, 'openSince'>
  // The student's profile, read for their editor observation (ADR 0022) and check-in choices.
  profile: ProfileStore
  analysisRuns: MistakeAnalysisStore
  // The watermark the State version is made from; null in memory, where nothing changes under a read.
  stateVersions: LearningStateSourceStore | null
  // One row per Teacher call: its cost and how it ended.
  teacherRuns: TeacherRunStore
  // The 60 proposing turns, and the Co-learner's separate calls, per student and Hanoi calendar day.
  dailyTurns: DailyTurnAllowance
  coLearnerAllowance: DailyTurnAllowance
  // The Extra Materials passages the Teacher retrieves for a Find; null where there is no
  // index to search, and then no turn researches.
  passageSearch: PassageSearch | null
  // Runs Co-learner analysis once the student has the reply.
  deferAfterReply: (work: () => Promise<void>) => void
}

// Settings with a default when left out.
export interface TurnSettings {
  now?: () => Date
  // Whether the server accepts Editor snapshots at all. On unless the configuration turns it off,
  // for a rollback without a deploy.
  editorSnapshotsOn?: boolean
  // Whether the Teacher may check in at all. On by default; off is a rollback without a deploy.
  teacherCheckInsOn?: boolean
  // How long the Teacher has to pick a Daily plan before the next items are taken; 20 s unless a
  // test shortens it.
  dailyPlanWaitMs?: number
  // How long a turn waits for queued Submission analysis; 3 s unless a test shortens it.
  pendingEvidenceWaitMs?: number
  // The commit this server is running, and the course history entry in force, kept on decisions.
  codeVersion?: string
  courseHistoryId?: number | null
  // Overrides k, the threshold and the number of rewrites.
  retrieval?: Partial<ResearchConfig>
  // Server-only opt-in. Overrides can only reduce the hard research ceilings.
  agenticResearch?: { limits?: Partial<ResearchLimits> }
  // The VerifyShield's Response package gate. A test replaces it only to see the turn fail closed.
  responseGate?: typeof ruleResponsePackage
}

// What an event that may call the language model needs besides the environment, read once a turn
// from the administrator's settings.
export interface TurnModel {
  // Null where only the Co-learner is wanted, or no language model is configured.
  agents: Agents | null
  // The Co-learner, built on the same settings row as the Teacher. Without it nothing is analysed.
  coLearner?: CoLearner
  // The Learning event queue, given only while the administrator's Asynchronous Co-learner switch
  // is on (ADR 0025). Then a failed Submission and a chat message are sent to it for the worker
  // instead of analysed here; a send that fails is analysed here as before.
  learningEvents?: EventQueue
  verifyShieldOn: boolean
  // The administrator's adjustments to the move check. Without them every rule is on.
  ruleSettings?: VerifyShieldRuleSettings
}

// What a student's turn is run with: its environment, and the model it asks for only when the event
// needs one.
export interface TurnSource {
  environment: TurnEnvironment
  modelFor: (studentId: string) => Promise<TurnModel>
}

// A runtime flag that is on unless set to off, false or 0.
export function flagOnUnlessOff(envValue: string | null | undefined): boolean {
  const value = (envValue ?? '').trim().toLowerCase()
  return value !== 'off' && value !== 'false' && value !== '0'
}
