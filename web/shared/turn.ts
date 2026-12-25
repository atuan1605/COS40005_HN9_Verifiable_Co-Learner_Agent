export type ModuleState = 'mastered' | 'open' | 'closed'

// What the Syllabus says about the course in plain words: what it teaches, who it is for, the
// languages it uses and about how long it takes.
export interface CourseDescription {
  learn: readonly string[]
  audience: readonly string[]
  languages: readonly string[]
  expectedHours: number
}

interface RoadmapModuleBase {
  id: string
  name: string
  part: string
  summary: string
  current: boolean
  // False for a module the course spec lists without content; it counts
  // towards no Course progress.
  available: boolean
}

// An unlocked module carries the mastery the student is shown, from 0 to 1,
// rounded to whole percentage points. A closed module carries the reason it is
// closed and no mastery. An open module that has reached the threshold on
// understanding alone carries the reason it is not yet mastered: a passed
// exercise is still needed.
export type RoadmapModule =
  | (RoadmapModuleBase & { state: 'mastered' | 'open'; mastery: number; masteryReason?: string })
  | (RoadmapModuleBase & { state: 'closed'; closedReason: string })

export type MaterialBlock =
  | { type: 'text', markdown: string }
  | { type: 'code', code: string }
  | { type: 'image', url: string, alt: string }
  | { type: 'video', url: string, title: string }

export type ModuleMaterials = readonly MaterialBlock[]

export interface ExerciseCheck {
  name: string
  expression: string
  expected: string
  // What the lecturer says when this test fails, when they wrote any.
  feedback?: string
}

export interface ExerciseChoice {
  id: string
  title: string
}

export interface CurrentExercise {
  id: string
  title: string
  statement: string
  starterCode: string
  tests: readonly [ExerciseCheck, ExerciseCheck, ExerciseCheck]
}

// The marking of a quiz question the student has answered: their latest choice,
// whether it is right, and, once a choice is right, the correct choice and the
// explanation. A question answered only wrongly so far carries neither, so the
// student can retry it for mastery without the answer in front of them
// (ADR 0019); it carries the lecturer's feedback on the choice instead.
export interface QuizResult {
  choice: number
  correctIndex: 0 | 1 | 2 | 3 | null
  correct: boolean
  explanation: string | null
  feedback?: string
}

export interface QuizQuestionView {
  id: string
  prompt: string
  choices: readonly [string, string, string, string]
  // null until the student answers this question.
  result: QuizResult | null
  // Set while the question has been answered only wrongly: it can be retried.
  canPractise?: boolean
}

export interface QuizSelection {
  questionId: string
  choice: number
  practice?: boolean
}

export interface WorkingAreaView {
  mode: 'learn' | null
  moduleId: string
  moduleName: string
  materials: ModuleMaterials
  exercise: CurrentExercise
  exercises: readonly ExerciseChoice[]
  // The module's quiz, shown in Learn mode after the materials. Each question
  // carries its marking only once answered.
  quiz: readonly QuizQuestionView[]
}

// The agent that makes proposals.
export type TurnAgent = 'teacher'

// The agent a stored decision names: the Teacher for a ruled move, the Co-learner for a checked
// Mistake analysis, the Interviewer for a checked Interview question or analysis.
export type DecisionAgent = TurnAgent | 'co_learner' | 'interviewer'

// A verdict a stored decision may carry: a ruled move is allowed, blocked or downgraded; a
// Mistake analysis is allowed, trimmed or blocked.
export type DecisionVerdict = 'allow' | 'block' | 'downgrade' | 'trim'

// What the student's latest checked submission of the current exercise showed; `none` when there is none.
export type SubmissionStanding = 'passed' | 'failed' | 'none'

// One rule the VerifyShield applied to a proposal, in the order it applied them.
export interface RuleCheck {
  ruleId: string
  passed: boolean
  reasonCode: string
}

// A PDF a student reads beside the modules.
export interface ExtraMaterial {
  title: string
  url: string
}

export interface Quote {
  text: string
  source: 'agent' | 'materials'
  moduleId: string
}

export interface ConversationMessage {
  id: string
  author: 'student' | 'teacher' | 'event'
  name: string
  role: string
  text: string
  exerciseId: string
  approvedMove: string | null
  openInLearn: boolean
  // Text the student placed in the message from an agent reply or the materials.
  quote?: Quote
  // ISO time the message was written; absent for messages stored before
  // times were recorded.
  createdAt?: string
  // The passage the Teacher suggested reading, shown as a card under the reply.
  readingSuggestion?: ReadingSuggestion
}

// A passage of the Extra Materials the Teacher suggests reading:
// one retrieved this turn, as the VerifyShield checked.
export interface ReadingSuggestion {
  passageId: string
  // The Extra Materials file to open. Absent on a suggestion stored before files were named.
  url?: string
  documentTitle: string
  section: string
  page: number | null
}

// The record a research finding names. A plan decision's research words a
// passage this way, and the VerifyShield reads the same record.
export function passageRecord(passageId: string): string {
  return `passage:${passageId}`
}

// The id a research finding carries, naming its module.
export function passageFindingId(moduleId: string, record: string): string {
  return `passage:${moduleId}:${record}`
}

// The one sentence a research finding states.
export function passageFindingText(moduleName: string, passage: ReadingSuggestion): string {
  return `A concept question in ${moduleName} was answered from §${passage.section} of ${passage.documentTitle}${passage.page === null ? '' : `, p. ${passage.page}`}.`
}

// One research finding a plan decision keeps: the passage the Teacher retrieved
// or a reading the plan in force carries, plus where the passage is.
export interface ResearchFinding {
  id: string
  record: string
  moduleId: string
  text: string
  documentTitle: string
  section: string
  page: number | null
}

// The research a plan or revision decision was built beside. Absent when the
// plan had no passage behind it.
export interface ResearchFindings {
  findings: readonly ResearchFinding[]
}

// What a Teacher retrieval decision keeps: the classification, the query and
// the passages of each round, the passages handed to the Teacher, and the
// VerifyShield's verdict on the Teacher's reading suggestion, if it made one.
export interface RetrievalRecord {
  adaptive?: import('./research').ResearchTrace
  classification: 'needs_reading' | 'no_retrieval'
  rounds: { query: string, passages: { id: string, score: number }[] }[]
  handed: string[]
  suggestion: { passageId: string, verdict: 'allow' | 'block', reasonCode: string } | null
}

export interface RunOutput {
  stdout: string
  stderr: string
  error: { message: string, line: number } | null
}

export interface FinishedRun {
  moduleId: string
  exerciseId: string
  outcome: 'completed' | 'error' | 'stopped' | 'failed'
  errorType: string | null
  errorMessage?: string
}

export function isRunOutcome(value: unknown): value is FinishedRun['outcome'] {
  return value === 'completed' || value === 'error' || value === 'stopped' || value === 'failed'
}

export function isRunErrorType(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z_]\w{0,63}$/.test(value)
}

export interface PracticeTestResult {
  name: string
  passed: boolean
  expected: string
  actual: string
}

// What the workspace posts to `/turn`, one shape per event. The server checks every field again:
// these types keep the page and the turn handler agreed on the names.
export type TurnRequestEvent =
  | { event: 'open' }
  | { event: 'select_module' | 'preview_module' | 'plan_request', moduleId: string }
  | { event: 'plan_start', moduleId?: string }
  // Today has no Daily plan yet: the Teacher is asked for one. Does nothing once there is one.
  | { event: 'daily_plan' }
  | { event: 'select_exercise', exerciseId: string }
  | { event: 'dismiss_study_suggestion', key: string }
  // The student has been quiet in Practice mode, so the Teacher may check in.
  | { event: 'idle' }
  | MessageRequest
  | SubmissionRequest
  | RunFinishedRequest
  | QuizAnswerRequest
  // The hash and draft of a paused edit. The server keeps only the hash (ADR 0022).
  | { event: 'editor_snapshot', moduleId: string, exerciseId: string, hash: string, code: string }

export interface MessageRequest {
  event: 'message'
  text: string
  // The same id on a retry, so the message is stored and answered once.
  clientMessageId?: string
  moduleId?: string
  exerciseId?: string
  draft?: string | null
  run?: RunOutput | null
  quote?: Quote
}

export interface SubmissionRequest {
  event: 'submission'
  code: string
  // The browser's own counts. The server runs the tests again and ignores them.
  results: readonly PracticeTestResult[]
  // The same id on a retry, so the submission is recorded once.
  attemptId?: string
  moduleId?: string
  exerciseId?: string
}

export interface RunFinishedRequest extends FinishedRun {
  event: 'run_finished'
  eventId: string
}

export interface QuizAnswerRequest {
  event: 'quiz_answer'
  moduleId: string
  questionId: string
  choice: number
  firstAnswer?: true
  // Set on a retry of a question answered wrongly; the same id when the request is sent again.
  practiceEventId?: string
}

// `checking`: the Teacher's reply is buffered while the VerifyShield rules it.
export type SubmissionStage = 'testing' | 'analysing' | 'answering' | 'checking'

export type TurnEvent =
  | { type: 'text', author: 'teacher', delta: string }
  | { type: 'progress', stage: SubmissionStage }
  | { type: 'state', state: RedrawState }

export interface TraceVerdict {
  decision: 'allow' | 'block' | 'downgrade'
  ruleId: string
  reasonCode: string
}

export interface AgentTrace {
  agent: TurnAgent
  proposal: string | null
  scope: string | null
  verdict: TraceVerdict | null
}

export interface TraceMastery {
  moduleId: string
  mastery: number
}

export interface TurnTrace {
  active: boolean
  verifyShieldOn: boolean
  masteries: readonly TraceMastery[]
  unlockedModuleIds: readonly string[]
  agents: readonly AgentTrace[]
}

// One step of the Teacher's plan for a module, as the student sees it.
export interface LearningPlanStepView {
  id: string
  title: string
  // The step the student is on.
  current: boolean
  // Verified by the student's records, never by an agent.
  done: boolean
  // Why the step is there, in the student's words, or null when the plan or the
  // step carries no grounded reason.
  reason: string | null
  // On a materials step: the passage of the Extra Materials to read,
  // as the VerifyShield checked it against the research findings, or null.
  reading: ReadingSuggestion | null
}

// The Teacher's plan for the module the student opened: proposed until the
// student presses Start, then agreed. Null for a module with no plan.
export interface LearningPlanView {
  moduleId: string
  revision: number
  agreed: boolean
  steps: readonly LearningPlanStepView[]
  // The index of the step the student is on, from 0.
  currentStep: number
}

export type DailyPlanStepKind = 'materials' | 'quiz' | 'exercise' | 'review_mistakes'

export interface DailyPlanStepView {
  // Unique in the plan.
  id: string
  kind: DailyPlanStepKind
  // The quiz question or exercise id; empty for the materials and review steps.
  ref: string
  moduleId: string
  moduleName: string
  title: string
  // Verified by the student's records, never by an agent.
  done: boolean
  // Null when the server chose the step or its reason was not grounded.
  reason: string | null
}

// Today's plan, the same whichever module is open (ADR 0028).
export type DailyPlanView =
  // Not made yet: the page asks for it with `daily_plan`.
  | { status: 'missing' }
  // Not made and not to be asked for now, as during an Interview.
  | { status: 'unavailable' }
  // Every step is in course order. `day` is the Vietnam date, YYYY-MM-DD.
  | { status: 'ready', day: string, steps: readonly DailyPlanStepView[] }
  // Every item of the open modules is done, but this module is not mastered yet.
  | { status: 'practise', moduleId: string, moduleName: string }
  | { status: 'complete' }

// What the student has finished in the course, for the progress panel: each passed
// exercise and the verified attempts it took. Mastery per module is the roadmap's.
export interface ProgressView {
  completedExercises: readonly {
    moduleId: string
    moduleName: string
    exerciseId: string
    title: string
    attempts: number
  }[]
}

// Where the study suggestion's button takes the student. The page performs it
// with the controls the student already has; it never submits code.
export type StudySuggestionAction =
  | { kind: 'learn', moduleId: string }
  | { kind: 'practice', moduleId: string, exerciseId: string }
  | { kind: 'study', moduleId: string, exerciseId: string }

// The one next step the rules chose from the student's activity log, shown in a
// dialog until it is dismissed. `key` names this episode of the step, and goes
// back with the dismissal.
export interface StudySuggestionView {
  key: string
  sentence: string
  button: string
  action: StudySuggestionAction
}

// One weak spot as the student sees it: the module, how many mistakes are still
// open there, and the exercises or quiz questions they sit on, in plain words.
export interface WeakSpotCard {
  moduleId: string
  moduleName: string
  count: number
  targets: readonly string[]
}

export interface RedrawState {
  displayName: string
  course: string
  // The course's Extra Materials, when its spec lists any.
  courseExtraMaterials?: readonly ExtraMaterial[]
  // The course's description for the Syllabus, when its spec has one.
  courseDescription?: CourseDescription
  courseRoadmap: RoadmapModule[]
  // Where the mark on every mastery bar sits, from the course spec.
  masteryThreshold: number
  workingArea: WorkingAreaView
  conversation: ConversationMessage[]
  // The learning pattern's weak spots in plain words, so the student knows what to work on.
  weakSpots: readonly string[]
  // The same weak spots as cards for the Weak spots layout: one per module.
  weakSpotCards: readonly WeakSpotCard[]
  progress: ProgressView
  // The plan the Teacher proposed for the current module, or null when there is none.
  learningPlan: LearningPlanView | null
  dailyPlan?: DailyPlanView
  // The study suggestion to show, or null when there is none or it was dismissed.
  studySuggestion: StudySuggestionView | null
  trace?: TurnTrace
  // A short note about the turn, e.g. that the daily turn limit was reached.
  notice?: string
  // Set on the turn that resolves earlier mistakes on the same Quiz question.
  mistakePattern?: 'resolved'
}

// One tool an agent called while it worked out its move: the tool name, what the model asked for,
// and a short summary of what came back. The full result is not kept.
export interface ToolCallRecord {
  name: string
  input: unknown
  summary: string
}

// The Teacher's tool that reads the student's stored mastery, named once for the server, its prompt
// and the decision review.
export const studentMasteryTool = 'get_student_mastery'

// The most steps an agent may take in one tool loop; reaching it means no move that turn.
export const maxToolSteps = 3

// The fixed words stored when the Teacher cannot answer. The conversation shows them as an
// error line rather than a chat bubble.
export const teacherFallback = 'The Teacher could not answer just now. Please try again.'

// What a Find says when no passage is found, and when the search itself failed. No model writes them.
export const findNotFoundReply = 'I couldn\'t find anything about that in the Extra Materials.'
export const findSearchFailedReply = 'I couldn\'t search the Extra Materials just now. Please try again.'
