import type { Campus } from './campus'
import type { CourseProgress } from './course-progress'
import type { MistakeTarget } from './learning-pattern'
import type { MistakeAnalysis } from './mistake-analysis'
import type { ModuleState, PracticeTestResult } from './turn'

// What the staff review page shows about one student. Staff read it; a student
// never does. Review signals are worked out when the page opens and are never
// stored (ADR 0009).

export interface ReviewedStudent {
  displayName: string
  studentNumber: string
  campus: Campus | null
  email: string
}

export interface ReviewEvent {
  id: number
  type: string
  time: string
  payload: Record<string, unknown>
}

export interface ReviewSubmission {
  id: string
  moduleId: string
  // The module's name; its id when the course no longer has it.
  moduleName: string
  exerciseId: string
  // The exercise's title; its id when the course no longer has it.
  exerciseTitle: string
  code: string
  results: PracticeTestResult[]
  outcome: 'passed' | 'failed' | 'refused'
  message: string | null
  time: string
}

export interface ReviewMessage {
  id: string
  sequence: number
  author: 'student' | 'teacher' | 'event'
  text: string
  exerciseId: string
  time: string | null
}

// One module's conversation as the review lists it; its messages are read on a page of their own.
export interface ReviewConversationSummary {
  moduleId: string
  moduleName: string
  messageCount: number
  // When the latest message was sent; null when no message kept a time.
  latestAt: string | null
}

// One module's conversation with a student, every message oldest first.
export interface StaffConversation {
  student: ReviewedStudent
  moduleId: string
  moduleName: string
  messages: ReviewMessage[]
}

export type ReviewSignalKind = 'large_paste_then_pass' | 'pass_without_run'

// Something for a person to look at. It never says what the student meant.
export interface ReviewSignal {
  kind: ReviewSignalKind
  moduleId: string | null
  exerciseId: string
  summary: string
  // The activity events behind it, oldest first, so the page can link to each.
  eventIds: number[]
}

export interface ReviewPlanStep {
  kind: string
  // The step in words, read from the module content; the step's ref when the
  // module no longer has it.
  title: string
}

// One revision of a plan. Revisions are append-only, so the list is the plan's history.
export interface ReviewPlanRevision {
  revision: number
  steps: ReviewPlanStep[]
  currentStep: number
  agreedAt: string | null
  time: string
  // What brought this revision about; null for a first proposal.
  trigger: string | null
}

export interface ReviewPlan {
  moduleId: string
  // The module's name; its id when the course no longer has it.
  moduleName: string
  // Oldest first; the last is the plan in force.
  revisions: ReviewPlanRevision[]
}

// One day's plan, with what the student's records show done now.
export interface ReviewDailyPlan {
  // The Vietnam date, YYYY-MM-DD.
  day: string
  // Whether the Teacher chose the steps or the server took the next items in order.
  source: 'teacher' | 'fallback'
  time: string
  steps: { kind: string, title: string, moduleName: string, done: boolean, reason: string | null }[]
}

// An exercise or quiz question with the words staff read it by: the exercise's title, or
// "Quiz question 2" by its place in the module's quiz; its id when the course no longer has it.
export interface ReviewNamedTarget extends MistakeTarget {
  title: string
}

// A module where two or more mistakes are unresolved, with the exercise or
// question each sits on, sorted by kind then id.
export interface ReviewWeakSpot {
  moduleId: string
  // The module's name; its id when the course no longer has it.
  moduleName: string
  count: number
  targets: readonly ReviewNamedTarget[]
  lastSeen: string
}

// The whole learning pattern, including the habits the student never sees: the
// student sees only the weak spots, in plain words. Each item keeps its ids for
// linking and carries the names read from the course the student is enrolled in.
export interface ReviewLearningPattern {
  weakSpots: readonly ReviewWeakSpot[]
  recurringErrors: readonly { kind: string, count: number }[]
  exerciseAttempts: readonly { exerciseId: string, title: string, attempts: number, passed: boolean }[]
  // The hint levels (1 to 3) the VerifyShield approved in each module.
  hintRungs: readonly { moduleId: string, moduleName: string, rungs: readonly number[] }[]
  materialsSeconds: readonly { moduleId: string, moduleName: string, seconds: number }[]
}

// One module's stored mastery (ADR 0008) as the owning lecturer sees it (ADR 0013).
export interface ReviewModuleMastery {
  moduleId: string
  name: string
  mastery: number
  state: ModuleState
}

// The Course progress section: the student's progress over every module the course lists, and each module's mastery.
export interface ReviewMastery {
  progress: CourseProgress
  // In course order.
  modules: ReviewModuleMastery[]
}

// Where a Mistake record's evidence sits on the review: a Submission on the page, an activity
// event of the Run or Quiz answer, the student's message in a module's conversation, or an Editor
// snapshot's activity event, whose code was never kept.
export type ReviewMistakeEvidence =
  | { kind: 'submission', submissionId: string }
  | { kind: 'event', eventId: number }
  | { kind: 'message', moduleId: string, messageId: string }
  | { kind: 'snapshot', eventId: number }

// One checked Mistake record (ADR 0014) as staff read it. It is the Co-learner's observation,
// not a verdict, and never changes mastery.
export interface ReviewMistakeRecord {
  id: string
  source: 'submission' | 'run' | 'quiz_answer' | 'student_message' | 'snapshot'
  moduleId: string
  // The module's name; its id when the course no longer has it.
  moduleName: string
  exerciseId: string | null
  questionId: string | null
  errorKind: MistakeAnalysis['mistakes'][number]['errorKind']
  observation: string
  confidence: MistakeAnalysis['mistakes'][number]['confidence']
  time: string
  // Null when the reference does not lead to this student's own work in the reviewed course.
  evidence: ReviewMistakeEvidence | null
}

// One Co-learner run's log entry (ADR 0014) as staff read it. It holds the stage timings, the
// tokens, the outcome and the checked analysis; never the prompt, the student's code or message.
export interface ReviewCoLearnerRun {
  turnId: string
  source: ReviewMistakeRecord['source']
  moduleId: string
  // The module's name; its id when the course no longer has it.
  moduleName: string
  exerciseId: string | null
  questionId: string | null
  startedAt: string
  // How long the model call took, and the VerifyShield check after it.
  modelMs: number
  verificationMs: number
  // Null when the provider reported no count.
  tokens: { input: number | null, output: number | null }
  // `timeout`: no analysis came in time. `blocked`: the VerifyShield or the analysis's shape refused it.
  outcome: 'ok' | 'timeout' | 'blocked'
  verdict: 'allow' | 'trim' | 'block' | null
  // The analysis as checked; null unless the outcome is `ok`.
  analysis: MistakeAnalysis | null
  // What the model returned before the VerifyShield screened it, for staff only. Null on a timeout,
  // a failed call, or a run stored before it was kept. It may quote code or the answer the check removed.
  rawOutput: string | null
  // Null when the reference does not lead to this student's own work in the reviewed course.
  evidence: ReviewMistakeEvidence | null
}

// The Teacher check-ins the student's Activity log holds, counted by outcome, and how many
// delivered ones the student acted on within ten minutes. Worked out on opening; never stored.
export interface ReviewCheckIns {
  delivered: number
  silent: number
  stale: number
  useful: number
  // useful / delivered, 0 when nothing was delivered.
  usefulnessRate: number
}

export interface StaffReview {
  student: ReviewedStudent
  courseId: string
  // The most recent activity, newest first.
  activity: ReviewEvent[]
  submissions: ReviewSubmission[]
  // Newest first.
  conversations: ReviewConversationSummary[]
  signals: ReviewSignal[]
  // The module plans made before the Daily plan (ADR 0028).
  plans: ReviewPlan[]
  // Newest first.
  dailyPlans?: ReviewDailyPlan[]
  learningPattern: ReviewLearningPattern
  // The Teacher check-ins from the whole Activity log, counted by outcome.
  checkIns: ReviewCheckIns
  // The checked Mistake records, newest first.
  mistakeRecords: ReviewMistakeRecord[]
  // The Co-learner's run log for the student, newest first.
  coLearnerRuns: ReviewCoLearnerRun[]
  // For the owning lecturer only; an administrator's review has none (ADR 0013).
  mastery?: ReviewMastery
}

// One item of Evidence replayed through the BKT estimate, as the owning lecturer reads it.
// `raised` moved mastery up, a wrong answer included when the learning step lifts it; `held` left
// it where it was, since mastery never falls (ADR 0018);
// `did_not_count` was not an observation, for the reason given (ADR 0019).
export interface KnowledgeTraceStep {
  evidence:
    | { kind: 'submission', exerciseId: string, passed: boolean }
    | { kind: 'quiz_answer', questionId: string, passed: boolean }
  time: string
  before: number
  after: number
  tag: 'raised' | 'held' | 'did_not_count'
  reason: 'exercise_already_passed' | 'question_already_answered_right' | null
  // This step first made the module mastered: the threshold reached with a passed exercise.
  firstMastered: boolean
  // The course's mastery threshold in force at this step's time differs from today's (Course history).
  thresholdChanged: boolean
  // What the student did in the module since the previous step (since the start for the first).
  activity: KnowledgeTraceActivity
}

// The student's activity in one module over a stretch of time, from records already kept. It is
// never evidence and never moves mastery. Messages are only counted: no text is copied.
export interface KnowledgeTraceActivity {
  // Finished Runs, oldest first.
  runs: { exerciseId: string | null, outcome: string | null }[]
  // The hint rungs the VerifyShield approved, from the Decision log, in the order reached.
  hintRungs: number[]
  materialsSeconds: number
  // Pastes the Review signal counts as large.
  largePastes: { exerciseId: string | null, characters: number }[]
  // Checked Mistake analyses, oldest first.
  mistakes: { errorKind: string, exerciseId: string | null, questionId: string | null }[]
  // Messages in the module's conversation that kept a time.
  messageCount: number
}

// Knowledge Tracing: how one module's mastery got where it is, worked out on opening from the
// evidence under today's mastery rules. It is never stored and changes nothing.
export interface KnowledgeTrace {
  student: ReviewedStudent
  moduleId: string
  // The module's name; its id when the course no longer has it.
  moduleName: string
  // Today's threshold, which the whole trace is worked out with.
  threshold: number
  // Mastery before any evidence.
  prior: number
  // Oldest first; the last step's `after` is the module's mastery from evidence.
  steps: KnowledgeTraceStep[]
  // What the student did in the module after the last step (everything, when there is no step).
  trailingActivity: KnowledgeTraceActivity
  // The module's messages that kept no time, so sit between no two steps. Counted, never copied.
  untimedMessageCount: number
}

export interface StaffAccessEntry {
  id: number
  time: string
  actorEmail: string
  actorRole: 'administrator' | 'lecturer'
  studentId: string
  studentNumber: string | null
  opened: 'student_review' | 'student_conversation' | 'knowledge_tracing' | 'interviews'
  courseId: string | null
  // The module whose conversation or Knowledge Tracing was opened; null for a review.
  moduleId: string | null
  // That module's name, filled in for the administrator's page.
  moduleName: string | null
}
