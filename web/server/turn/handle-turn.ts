import type { ActivityEvent, ActivityRecorder, ActivityRow } from '../activity-recorder'
import type { StudySuggestionView, ConversationMessage, CurrentExercise, FinishedRun, LearningPlanView, PracticeTestResult, ProgressView, QuizQuestionView, Quote, RedrawState, RunOutput, TurnEvent, TurnTrace, WeakSpotCard } from '../../shared/turn'
import { createAgentTools, type TurnTools } from '../agent-tools'
import { defaultResearchConfig, researchDecision, researchFindingsFor, researchOperation, ResearchSearchFailed, type AdaptiveResearchOptions, type ResearchConfig, type ResearchLimits, type ResearchResult } from '../agents'
import { materialsText } from '../../shared/materials'
import type { PassageSearch } from '../passage-search'
import { readingSuggestionRuleId, ruleResponsePackage, type ResponsePackageGate, type ResponsePackageVerdict, type RuleCheck } from '../verify-shield'
import { teacherFallback, passageRecord, type ReadingSuggestion, type ResearchFindings, type RetrievalRecord } from '../../shared/turn'
import { moveKey, roleTable, submissionCheckForResult, type Agents, type AnsweredQuizResult, type Move, type ReadingPassage, type SubmissionCheck, type TeacherContext } from '../agents'
import { buildPlanningBrief, learningContext, planningBriefMove, readMastery, type ActivityAnalysis, type BriefModule, type ChatAnalysis, type CoLearner, type EventQueue, type EvidenceAnalysis, type LearningEvent, learningEventSchemaVersion, type PlanningBrief, recordedSign, supportSign, type RecordedSign, type SupportSign } from '../co-learner'
import { canonicalModuleId, defaultCourseId, presentedRoadmap, redirectText, roadmapForStanding, studyModule, type Course, type Exercise, type StudyModule } from '../course'
import { createMemoryCourseStore, type CourseStore } from '../storage/course-store'
import type { ConversationStore, ResumePoint, StoredMessage } from '../storage/conversation-store'
import { isRunErrorType, isRunOutcome, type TurnAgent } from '../../shared/turn'
import { createMemoryQuizAnswerStore, type QuizAnswerRow, type QuizAnswerStore } from '../storage/quiz-answer-store'
import {
  createMemoryEvidenceStore,
  estimateCourse,
  furthestUnlockedModuleId,
  legacyUnlocksFor,
  readStoredMastery,
  saveMasteryFromEvidence,
  standingFor,
  storedCourseEstimate,
  type CourseEstimate,
  type CourseStanding,
  type EvidenceStore,
  type MasteryStore,
  type StoredMastery,
  type UnlockStore,
} from '../student-model'
import { dailyProposingTurnLimit, type DailyTurnAllowance } from '../storage/daily-turn-allowance'
import type { DecisionLogStore, DecisionRecord } from '../storage/decision-log'
import type { LearningPlanStore, NewLearningPlan } from '../storage/learning-plan-store'
import type { NewSubmission, StoredSubmission, SubmissionStore } from '../storage/submission-store'
import { couldNotCheck, type Sandbox, type SandboxReport } from '../sandbox'
import { type DiagnosticActivity, type MistakeAnalysisVerdict, type Proposal, type TurnSnapshot, type Verdict } from '../verify-shield'
import { planProgress, planStepTitle, planTriggers, planView, type LearningPlan, type PlanProgress, type PlanRecords, type PlanStep } from '../learning-plan'
import { gatherLearningPattern } from '../learning-pattern/gather'
import type { LearningPattern, MistakeTarget } from '../learning-pattern'
import { weakSpotFor } from '../learning-pattern'
import { chooseStudyStep, studySuggestionKey, visibleStudySuggestion, type StudyStep } from '../study-suggestion'
import type { StudySuggestionStore } from '../storage/study-suggestion-store'
import type { ProfileStore } from '../storage/profile-store'
import type { CheckedChatAnalysis, MistakeAnalysisStore } from '../storage/mistake-analysis-store'
import type { TeacherRun, TeacherRunStore } from '../storage/teacher-run-log'
import type { LearningStateSourceStore } from '../storage/learning-state-source-store'
import type { TeacherRunOutcome } from '../../shared/teacher-run-log'
import { chatWork, recordDiagnosticActivity } from './mistake-analysis'
import type { MistakeAnalysis } from '../../shared/mistake-analysis'

const dailyTurnLimitNotice = `You have used your ${dailyProposingTurnLimit} turns for today. The Teacher will answer again tomorrow.`
const runReviewFallback = 'Start with the error shown for this Run. Check what the message points to before trying again.'
const quizReviewFallback = 'Read the question again and compare what your chosen answer does with what the question asks.'
const planFallback = 'The Teacher could not make a learning plan just now. Please try again.'

type TurnState = Omit<RedrawState, 'notice'>
type InnerEvent = Exclude<TurnEvent, { type: 'state' }> | { type: 'state', state: TurnState }

interface TurnFlags {
  notice: string | null
  mistakePattern?: 'resolved'
}

// A failed call to the provider used to be swallowed whole, so a wrong model
// name or an unsupported request shape reached the student as "could not
// answer" and left no trace anywhere. The student still sees only the
// fallback; the server log says why.
function logModelFailure(what: string, cause: unknown): void {
  const message = cause instanceof Error ? cause.message : String(cause)
  console.error(`Language model failed (${what}): ${message}`)
}

export class SignInRequiredError extends Error {
  readonly statusCode = 401

  constructor() {
    super('Sign in required')
    this.name = 'SignInRequiredError'
  }
}

export class UnknownExerciseError extends Error {
  readonly statusCode = 400

  constructor() {
    super('That exercise is not part of this module.')
    this.name = 'UnknownExerciseError'
  }
}

// Where the student is: a module and an exercise in one course. The course is the one read for
// this turn, so every helper that has the placement reads the same course.
interface Placement {
  course: Course
  module: StudyModule
  exercise: Exercise
}

export interface TurnRequest {
  sessionStudentId: string | null
  body: unknown
}

export interface TurnOptions {
  // The VerifyShield's Response package gate. Absent, the real one rules; a test replaces it
  // only to see the turn fail closed.
  responseGate?: typeof ruleResponsePackage
  stateVersions?: LearningStateSourceStore
  analysisRuns?: MistakeAnalysisStore
  // The Co-learner, built on the same settings row as the Teacher. Without it no evidence or chat
  // message is analysed.
  coLearner?: CoLearner
  // The Learning event queue, given only while the administrator's Asynchronous Co-learner switch
  // is on (ADR 0025). Then a failed Submission and a chat message are sent to it for the worker
  // instead of analysed here; a send that fails is analysed here as before.
  learningEvents?: EventQueue
  // How long a turn waits for queued Submission analysis; 3 s unless a test shortens it.
  pendingEvidenceWaitMs?: number
  // One row per Teacher call: its cost and how it ended. Absent in tests that are not about it.
  teacherRuns?: TeacherRunStore
  deferAfterReply?: (work: () => Promise<void>) => void
  verifyShieldOn?: boolean
  decisions?: DecisionLogStore
  evidence?: EvidenceStore
  quizAnswers?: QuizAnswerStore
  unlocks?: UnlockStore
  // The stored copy of mastery (ADR 0008). Without it the turn estimates from the ledger
  // on every request, as before the table existed.
  mastery?: MasteryStore
  // Where the course is read from, once a turn, and which course. Without them the turn is about
  // the Python course held in memory.
  courses?: CourseStore
  courseId?: string
  // Append-only activity. Absent in tests that are not about the log.
  activity?: ActivityRecorder
  // The student's profile, read for their editor observation choice (ADR 0022).
  // Without it observation counts as off.
  profile?: ProfileStore
  // Whether the server accepts Editor snapshots at all. Absent means on; the
  // route turns it off from configuration for a rollback without a deploy.
  editorSnapshotsOn?: boolean
  // Whether students' Teacher check-ins switch is honoured. Absent means on; off restores
  // the plan-only check-in for every student, for a rollback without a deploy (Spec 06).
  teacherCheckInsOn?: boolean
  // One proposing turn per student per calendar day. Absent in tests that are not about the limit,
  // which then does not apply. The day is the Hanoi calendar day of `now`.
  dailyTurns?: DailyTurnAllowance
  // One Co-learner model call per student per calendar day, separate from the Teacher's turns.
  // Absent in tests that are not about the limit, which then does not apply.
  coLearnerAllowance?: DailyTurnAllowance
  now?: () => Date
  // The commit this server is running, and the course history entry in force.
  // Absent in tests that are not about the decision log's versions.
  codeVersion?: string
  courseHistoryId?: number | null
  // Re-runs the submission. Absent only where a test is not submitting; a submission
  // with no sandbox is refused and records no pass.
  sandbox?: Sandbox
  // Keeps the code, the per-test results and the outcome. Absent in tests that do not read it.
  submissions?: SubmissionStore
  // The Teacher's plans, append-only. Absent in tests that are not about plans,
  // which then never ask the Teacher for one and show none.
  plans?: LearningPlanStore
  // The study suggestions the student has dismissed. Without it none is remembered, so a
  // dismissed suggestion would show again; the suggestion itself is read from `activity`.
  studySuggestions?: StudySuggestionStore
  // The supplementary passages the Teacher retrieves for a concept question.
  // Without it no turn retrieves. `retrieval` overrides k, the
  // threshold and the number of rewrites.
  passageSearch?: PassageSearch
  retrieval?: Partial<ResearchConfig>
  // Server-only opt-in. Overrides can only reduce the hard research ceilings.
  agenticResearch?: { limits?: Partial<ResearchLimits> }
}

export function studentIdForTurn(request: TurnRequest): string {
  if (typeof request.sessionStudentId !== 'string' || request.sessionStudentId.length === 0) {
    throw new SignInRequiredError()
  }

  return request.sessionStudentId
}

export function handleTurn(
  request: TurnRequest,
  store: ConversationStore,
  agents?: Agents,
  options?: TurnOptions,
): Promise<RedrawState> {
  studentIdForTurn(request)
  return collectTurn(request, store, agents, options)
}

export function streamTurn(
  request: TurnRequest,
  store: ConversationStore,
  agents?: Agents,
  options?: TurnOptions,
): AsyncGenerator<TurnEvent> {
  studentIdForTurn(request)
  return streamTurnBody(request, store, agents, options)
}

async function collectTurn(
  request: TurnRequest,
  store: ConversationStore,
  agents?: Agents,
  options?: TurnOptions,
): Promise<RedrawState> {
  let state: RedrawState | undefined
  for await (const event of streamTurnBody(request, store, agents, options)) {
    if (event.type === 'state') state = event.state
  }
  if (!state) throw new Error('The turn did not finish.')
  return state
}

async function* streamTurnBody(
  request: TurnRequest,
  store: ConversationStore,
  agents?: Agents,
  options?: TurnOptions,
): AsyncGenerator<TurnEvent> {
  const studentId = studentIdForTurn(request)
  const flags: TurnFlags = { notice: null }
  for await (const event of turnBody(studentId, request.body, store, flags, agents, options)) {
    if (event.type !== 'state') {
      yield event
      continue
    }
    yield {
      type: 'state',
      state: {
        ...event.state,
        ...(flags.notice ? { notice: flags.notice } : {}),
        ...(flags.mistakePattern ? { mistakePattern: flags.mistakePattern } : {}),
      },
    }
  }
}

async function* turnBody(
  studentId: string,
  body: unknown,
  store: ConversationStore,
  flags: TurnFlags,
  agents?: Agents,
  options?: TurnOptions,
): AsyncGenerator<InnerEvent> {
  // The ledger is read once a turn. A submission appends to it below and the
  // estimate is taken again, so the roadmap the student gets back already
  // counts the submission they just made.
  const quizStore = options?.quizAnswers ?? createMemoryQuizAnswerStore()
  const ledger = options?.evidence ?? createMemoryEvidenceStore(quizStore.observationsForStudent)
  const courses = options?.courses ?? createMemoryCourseStore()
  const [course, rows, knownPoint] = await Promise.all([
    courses.course(options?.courseId ?? defaultCourseId),
    ledger.forStudent(studentId),
    store.resumePoint(studentId),
  ])
  const unlocks = options?.unlocks
  let recordedUnlocks = await unlocks?.forStudent(studentId) ?? []
  const legacyUnlocks = legacyUnlocksFor(course, rows)
  const masteries = options?.mastery
  // The estimate this turn reads. New evidence is stored before it is read again, so the
  // roadmap the student gets back already counts what they just did; otherwise the stored
  // copy is taken as it stands, and a module with no row yet is computed and saved first.
  async function refreshEstimate(evidence: typeof rows, newEvidence = false): Promise<CourseEstimate> {
    const stored: StoredMastery[] | null = masteries
      ? newEvidence
        ? await saveMasteryFromEvidence(course, evidence, studentId, masteries)
        : await readStoredMastery(course, evidence, studentId, masteries)
      : null
    const read = (unlockedSoFar: readonly string[]) => stored
      ? storedCourseEstimate(course, stored, unlockedSoFar)
      : estimateCourse(course, evidence, unlockedSoFar)

    const estimate = read([...recordedUnlocks, ...legacyUnlocks])
    const newlyUnlocked = estimate.unlockedModuleIds.filter(id => !recordedUnlocks.includes(id))
    if (unlocks && newlyUnlocked.length) {
      recordedUnlocks = await unlocks.record(studentId, newlyUnlocked)
      return read(recordedUnlocks)
    }
    return estimate
  }
  let estimate = await refreshEstimate(rows)
  const settled = await viewPlacement(course, studentId, store, estimate, knownPoint)
  let placement = settled.placement
  const openedPoint = settled.point
  let standing = standingFor(estimate, placement.module.id)

  if (isEditorSnapshotRequest(body)) {
    const moduleId = typeof body.moduleId === 'string' ? canonicalModuleId(body.moduleId) : ''
    const exerciseId = typeof body.exerciseId === 'string' ? body.exerciseId : ''
    const hash = typeof body.hash === 'string' ? body.hash : ''
    const named = typeof body.studentId === 'string' ? body.studentId : null
    const module = studyModule(course, moduleId)
    const exercise = module?.exercises.find(item => item.id === exerciseId)
    // The flag, ownership, the unlocked module and the hash shape are refused before the
    // profile is read. Nothing about a refused snapshot is kept and no model is called.
    const canRecord = options?.editorSnapshotsOn !== false
      && (named === null || named === studentId)
      && module !== undefined && standing.unlockedModuleIds.includes(module.id)
      && exercise !== undefined
      && /^[0-9a-f]{8}$/.test(hash)
    if (canRecord && module && exercise && await editorObservationFor(options?.profile, studentId)) {
      const eventId = crypto.randomUUID()
      const saved = await recordDiagnosticActivity(options?.activity, {
        studentId,
        courseId: course.id,
        type: 'editor_snapshot',
        payload: { eventId, exerciseId: exercise.id, hash },
      })
      const code = typeof body.code === 'string' ? body.code : ''
      if (saved === 'stored' && code.trim() && options?.coLearner) {
        scheduleSnapshotAnalysis(
          studentId,
          { course, module, exercise },
          standingFor(estimate, module.id),
          code,
          { source: 'snapshot', id: eventId, studentId, courseId: course.id, moduleId: module.id, exerciseId: exercise.id },
          store, quizStore, options,
        )
      }
    }
    yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, null, options) }
    return
  }

  if (isOpenEvent(body)) {
    const existing = await store.messages(studentId, placement.module.id)
    if (existing.length === 0 && agents) {
      yield* introduceModule(studentId, placement, standing, store, quizStore, agents, flags, options)
      return
    }
    const mode = existing.length === 0 ? 'learn' : null
    yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, mode, options) }
    return
  }

  if (isModuleEvent(body, 'plan_request')) {
    if (body.moduleId === placement.module.id && agents && options?.plans) {
      const existing = await options.plans.latest(studentId, placement.module.id)
      if (!existing || existing.allStepsRetired) {
        if (await proposingTurnAllowed(studentId, options)) {
          const plan = await ensurePlan(studentId, placement, standing, store, quizStore, agents, options)
          if (!plan || plan.allStepsRetired) flags.notice = planFallback
        }
        else flags.notice = dailyTurnLimitNotice
      }
    }
    yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, null, options) }
    return
  }

  if (isDismissStudySuggestion(body)) {
    // Only the step the rules choose now can be dismissed, and only for the session student.
    const step = await studyStepFor(studentId, placement, standing, options)
    if (step && studySuggestionKey(step) === body.key) {
      await options?.studySuggestions?.dismiss(studentId, step.identity, step.anchor, options.now?.() ?? new Date())
    }
    yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, null, options) }
    return
  }

  if (isPlanStart(body)) {
    if (body.moduleId !== undefined && body.moduleId !== placement.module.id) {
      yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, null, options) }
      return
    }
    // Agreeing is a new revision with the time it was agreed, so no stored
    // revision is ever rewritten. A module with no plan, or one already
    // agreed, changes nothing; so does a plan whose steps were all retired (ADR 0015).
    const plan = await options?.plans?.latest(studentId, placement.module.id)
    if (plan && plan.agreedAt === null && !plan.allStepsRetired) {
      const agreedAt = (options?.now?.() ?? new Date()).toISOString()
      const agreed = { ...plan, revision: plan.revision + 1, agreedAt, createdAt: agreedAt }
      const records = await planRecordsFor(studentId, placement, quizStore, options)
      await options?.plans?.append(studentId, {
        moduleId: agreed.moduleId,
        revision: agreed.revision,
        steps: agreed.steps,
        // The step the student is on when they agree, from their records.
        currentStep: planProgress(agreed, records, placement.course.failuresBeforeRevision).currentStep,
        agreedAt,
        trigger: currentTriggers(plan.trigger),
        decisionTurnId: plan.decisionTurnId,
      })
      await options?.activity?.record({
        studentId,
        courseId: options.courseId ?? defaultCourseId,
        type: 'plan_agreed',
        payload: { moduleId: placement.module.id },
      })
    }
    yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, null, options) }
    return
  }

  if (isSelectModule(body) || isPreviewModule(body)) {
    const chosen = studyModule(course, canonicalModuleId(body.moduleId))
    // Choosing a closed module changes nothing. A preview never writes the resume point.
    if (!chosen || !standing.unlockedModuleIds.includes(chosen.id)) {
      yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, null, options) }
      return
    }
    const point = openedPoint
    const sameModule = point !== null && canonicalModuleId(point.moduleId) === chosen.id
    const exercise = sameModule
      ? chosen.exercises.find(item => item.id === point.exerciseId) ?? chosen.exercises[0]
      : chosen.exercises[0]
    const next = { course, module: chosen, exercise }
    const [existing, displayName, quizAnswers, pattern, plan] = await Promise.all([
      store.messages(studentId, chosen.id),
      store.displayName(studentId),
      quizStore.forStudentModule(studentId, chosen.id),
      learningPatternFor(studentId, next, options),
      options?.plans?.latest(studentId, chosen.id) ?? null,
      isPreviewModule(body) ? Promise.resolve() : adoptPlacement(studentId, store, next),
    ])
    const nextStanding = standingFor(estimate, next.module.id)
    // A preview of another module carries no suggestion: it records nothing and advises nothing.
    const suggestion = isPreviewModule(body) ? null : await studySuggestionFor(studentId, next, nextStanding, options)
    yield {
      type: 'state',
      state: composeState(next, nextStanding, existing, displayName, existing.length === 0 ? 'learn' : null, quizAnswers, pattern, await presentedPlan(studentId, next, quizStore, plan ?? null, options), suggestion),
    }
    return
  }

  if (isSelectExercise(body)) {
    const exercise = placement.module.exercises.find(choice => choice.id === body.exerciseId)
    if (!exercise) throw new UnknownExerciseError()
    const next = { ...placement, exercise }
    await adoptPlacement(studentId, store, next)
    await store.appendMessage(studentId, next.module.id, {
      author: 'event',
      approvedMove: null,
      text: exercise.title,
      exerciseId: exercise.id,
    })
    yield { type: 'state', state: await redraw(studentId, next, standing, store, quizStore, null, options) }
    return
  }

  if (isRunFinished(body)) {
    if (body.moduleId === placement.module.id && body.exerciseId === placement.exercise.id) {
      const type = isRunErrorType(body.errorType) ? body.errorType : null
      const message = typeof body.errorMessage === 'string' && body.errorMessage.trim()
        ? body.errorMessage.trim().slice(0, 1024)
        : 'The editor could not complete this Run.'
      const { course, module, exercise } = placement
      const saved = await recordDiagnosticActivity(options?.activity, {
        studentId, courseId: course.id, type: 'run_finished',
        payload: { moduleId: module.id, exerciseId: exercise.id, eventId: body.eventId, outcome: body.outcome, errorType: body.outcome === 'error' ? type : null },
      })
      if (saved === null && (body.outcome === 'error' || body.outcome === 'failed')) flags.notice = runReviewFallback
      if (agents && saved === 'stored' && (body.outcome === 'error' || body.outcome === 'failed')) {
        yield* answerMessage(studentId, placement, standing, {
          ...noSeenWork(),
          runOutput: { stdout: '', stderr: '', error: { message, line: 0 } },
          activityAnalysis: {
            proof: { source: 'run', id: body.eventId, studentId, courseId: course.id, moduleId: module.id, exerciseId: exercise.id, outcome: body.outcome },
            error: { type, message },
          },
        }, store, quizStore, agents, '', flags, options)
        return
      }
    }
    yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, null, options) }
    return
  }

  if (isQuizAnswer(body)) {
    const analysisEnabled = Boolean(options?.coLearner && options?.analysisRuns)
    if (body.practiceEventId) {
      const practice = await recordQuizPractice(studentId, placement, quizStore, body, options, analysisEnabled)
      // A retry is in the ledger, so mastery is taken again.
      if (practice?.retried) {
        standing = standingFor(await refreshEstimate(await ledger.forStudent(studentId), true), placement.module.id)
      }
      if (practice?.activityUnavailable) flags.notice = quizReviewFallback
      if (practice?.resolved) flags.mistakePattern = 'resolved'
      if (practice?.analysis && agents) {
        yield* answerMessage(studentId, placement, standing, {
          ...noSeenWork(),
          quizAnswer: { correct: false, questionId: body.questionId, choice: body.choice },
          activityAnalysis: practice.analysis,
        }, store, quizStore, agents, '', flags, options)
        return
      }
      yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, null, options) }
      return
    }
    const stepBefore = (await planStateFor(studentId, placement, quizStore, options))?.progress.currentStep
    const marked = await recordQuizAnswer(studentId, placement, store, quizStore, body)
    if (!marked) {
      yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, null, options) }
      return
    }
    // Only a stored answer feeds the ledger (through the quiz store), so mastery
    // is taken again only then; an invalid or repeat answer leaves it untouched.
    if (marked.stored) {
      standing = standingFor(await refreshEstimate(await ledger.forStudent(studentId), true), placement.module.id)
    }
    // A stored answer and a repeat that changes the question's answer both leave
    // an activity row: the ledger keeps the first answer only, so a repeat is the
    // only record that a wrong answer was put right, or a right one undone. A
    // repeat marks itself so the pattern never counts it beside the stored answer.
    const repeated = !marked.stored
    const previousCorrect = repeated && !body.firstAnswer ? await answeredBefore(
      options, studentId, placement.course.id, placement.module.id, body.questionId, marked.previousCorrect,
    ) : marked.previousCorrect
    const changed = !repeated || (!body.firstAnswer && marked.correct !== previousCorrect)
    let diagnosis: ActivityAnalysis | undefined
    if (changed) {
      const eventId = analysisEnabled && !repeated && !marked.correct ? crypto.randomUUID() : undefined
      const saved = await recordQuizActivity(studentId, placement, body, marked.correct, repeated, options?.activity, eventId)
      if (saved === 'stored' && eventId) diagnosis = quizAnalysis(studentId, placement, body, eventId)
      if (saved === 'stored' && repeated && marked.correct && !previousCorrect) flags.mistakePattern = 'resolved'
    }
    // A wrong answer brings the agents in, as a failed submission does, and so does
    // a right answer that finishes a step of the plan; any other right answer, and
    // a repeat of an answered question, does not.
    const stepAfter = marked.stored ? (await planStateFor(studentId, placement, quizStore, options))?.progress.currentStep : undefined
    const finishedStep = stepBefore !== undefined && stepAfter !== undefined && stepAfter > stepBefore
    if (marked.stored && (!marked.correct || finishedStep) && agents) {
      yield* answerMessage(studentId, placement, standing, {
        ...noSeenWork(),
        quizAnswer: { correct: marked.correct, questionId: body.questionId, choice: body.choice },
        activityAnalysis: diagnosis,
      }, store, quizStore, agents, '', flags, options)
      return
    }
    yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, null, options) }
    return
  }

  if (isSubmission(body)) {
    if (body.attemptId && (body.moduleId !== placement.module.id || body.exerciseId !== placement.exercise.id)) {
      flags.notice = 'The exercise changed. Open the original exercise to retry this submission.'
      yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, null, options) }
      return
    }
    await adoptPlacement(studentId, store, placement)
    if (options?.coLearner) yield { type: 'progress', stage: 'testing' }
    const report = await checkedSubmission(body.code, placement.exercise.tests, options?.sandbox)
    if (report.outcome === 'refused') {
      await rememberSubmission(options?.submissions, {
        studentId,
        moduleId: placement.module.id,
        exerciseId: placement.exercise.id,
        code: body.code,
        results: [],
        outcome: 'refused',
        message: report.message,
      })
      await store.appendMessage(studentId, placement.module.id, {
        author: 'event',
        approvedMove: null,
        text: report.message,
        exerciseId: placement.exercise.id,
      })
      flags.notice = report.message
      yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, null, options) }
      return
    }
    if (!agents) throw new Error('The agents have no language model.')
    const saved = await options?.submissions?.record({
      studentId,
      moduleId: placement.module.id,
      exerciseId: placement.exercise.id,
      code: body.code,
      results: report.results,
      outcome: report.results.every(result => result.passed) ? 'passed' : 'failed',
      message: null,
      ...(body.attemptId ? { submissionAttemptId: body.attemptId } : {}),
    })
    const results = saved?.results ?? report.results
    const testsPassed = results.filter(result => result.passed).length
    // Record the sandbox result before refreshing mastery. The counts the browser sent are not used.
    const observation = await ledger.append({
      studentId,
      moduleId: placement.module.id,
      exerciseId: placement.exercise.id,
      testsPassed,
      testsTotal: results.length,
      ...(body.attemptId ? { submissionAttemptId: body.attemptId } : {}),
    })
    await options?.activity?.record({
      studentId,
      courseId: options?.courseId ?? defaultCourseId,
      type: 'submitted',
      payload: {
        moduleId: placement.module.id,
        exerciseId: placement.exercise.id,
        testsPassed,
        testsTotal: results.length,
        ...(body.attemptId ? { eventId: body.attemptId } : {}),
      },
    })
    estimate = await refreshEstimate(await ledger.forStudent(studentId), true)
    standing = standingFor(estimate, placement.module.id)
    if (observation.replayed) {
      flags.notice = submissionSummary(results)
      yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, null, options) }
      return
    }
    await store.appendMessage(studentId, placement.module.id, {
      author: 'event',
      approvedMove: null,
      text: submissionSummary(results),
      exerciseId: placement.exercise.id,
    })
    yield* answerMessage(studentId, placement, standing, {
      ...noSeenWork(),
      submission: { code: saved?.code ?? body.code, results },
      submissionEvidenceRef: saved?.outcome === 'failed' ? saved.id : undefined,
    }, store, quizStore, agents, '', flags, options)
    return
  }

  if (isIdle(body)) {
    // The browser reports three quiet minutes in Practice mode. The Teacher checks in
    // once per quiet period, only on a Support sign, and only if the student allows it.
    // With the server flag off the sign is the plan alone, as before Spec 06.
    const sign = agents && await teacherCheckInsFor(options, studentId) && await quietPeriodOpen(studentId, options)
      ? (await supportSignFor(studentId, placement, quizStore, options)).sign
      : null
    if (agents && sign) {
      const before = (await store.messages(studentId, placement.module.id)).length
      // The stale check flips this if the state changed before release. The finally block
      // reads it so a dropped check-in is recorded as stale, not as a silent one.
      const checkIn = { stale: false }
      try {
        yield* answerMessage(studentId, placement, standing, { ...noSeenWork(), supportSign: sign, checkIn }, store, quizStore, agents, '', flags, options)
      }
      finally {
        // Recorded after the Teacher's choice, even when the stream closes early, so the sign
        // is used once whether it spoke or not. A fixed fallback message counts as delivered.
        const spoke = (await store.messages(studentId, placement.module.id)).length > before
        const outcome = checkIn.stale ? 'stale' : spoke ? 'delivered' : 'silent'
        await options?.activity?.record({
          studentId,
          courseId: options?.courseId ?? defaultCourseId,
          type: 'idle_check_in',
          payload: { moduleId: placement.module.id, exerciseId: placement.exercise.id, sign: recordedSign(sign), outcome },
        })
      }
      return
    }
    yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, null, options) }
    return
  }

  if (isMessage(body)) {
    if (!agents) throw new Error('The agents have no language model.')
    if ((body.moduleId && body.moduleId !== placement.module.id) || (body.exerciseId && body.exerciseId !== placement.exercise.id)) {
      flags.notice = 'Open the original exercise to retry this message.'
      yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, null, options) }
      return
    }
    await adoptPlacement(studentId, store, placement)
    const quote = messageQuote(body)
    const text = body.text.trim()
    const message = await store.appendMessage(studentId, placement.module.id, {
      author: 'student',
      approvedMove: null,
      text,
      exerciseId: placement.exercise.id,
      quote,
      ...(body.clientMessageId ? { clientMessageId: body.clientMessageId } : {}),
    })
    if (message.replayed) {
      yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, null, options) }
      return
    }
    // The message is already committed. A lost activity insert should not
    // strand its reply or make a retry of the request run it again.
    await options?.activity?.record({
      studentId,
      courseId: options.courseId ?? defaultCourseId,
      type: 'message_sent',
      payload: { moduleId: placement.module.id, hasQuote: quote !== null },
    }).catch(() => {
      console.error('Could not record the message activity.')
    })
    // While the agreed plan asks for the student's approach, their next message is it.
    const asking = await planStateFor(studentId, placement, quizStore, options)
    const approachStep = asking?.plan.agreedAt ? asking.plan.steps[asking.progress.currentStep] : undefined
    if (approachStep?.kind === 'approach') {
      await options?.activity?.record({
        studentId,
        courseId: options?.courseId ?? defaultCourseId,
        type: 'approach_written',
        payload: { moduleId: placement.module.id, exerciseId: approachStep.ref },
      })
    }
    yield* answerMessage(studentId, placement, standing, {
      ...noSeenWork(),
      draft: messageDraft(body),
      runOutput: messageRun(body),
      chatAnalysis: message.createdAt && chatWork(message.text.slice(0, 4_096)) ? {
        message: {
          source: 'student_message', id: message.id, studentId, courseId: placement.course.id,
          moduleId: placement.module.id, exerciseId: placement.exercise.id,
        },
        time: message.recordedAt ?? message.createdAt,
        text: message.text.slice(0, 4_096),
      } : undefined,
    }, store, quizStore, agents, quote ? `${quote.text}\n${text}` : text, flags, options)
    return
  }

  throw new Error('The turn endpoint does not accept that event.')
}

// The Co-learner's Support sign for the current module, from its verified records and the
// signs earlier check-ins used, together with the state version it was read at. With the
// rollback flag off only the plan counts.
async function supportSignFor(studentId: string, placement: Placement, quizStore: QuizAnswerStore, options?: TurnOptions): Promise<{ sign: SupportSign | null, stateVersion: string | undefined }> {
  const plan = await planStateFor(studentId, placement, quizStore, options)
  // The Learning context carries the verified Recurring mistakes in the current module, which
  // the sign offers. Standing is never re-derived here: only `verified` ones are passed on.
  const learning = await learningContext(
    { studentId, courseId: placement.course.id, moduleId: placement.module.id, exercise: placement.exercise },
    { course: placement.course, courseHistoryId: options?.courseHistoryId, sources: { ...options, quizAnswers: quizStore } },
  )
  if (options?.teacherCheckInsOn === false) return { sign: plan ? { kind: 'plan' } : null, stateVersion: learning.stateVersion }
  const records = await planRecordsFor(studentId, placement, quizStore, options)
  const used = records.activity
    .filter(event => event.type === 'idle_check_in' && isRecordedSign(event.payload.sign))
    .map(event => ({ sign: event.payload.sign as RecordedSign, time: event.time }))
  const recurringMistakes = (learning.recurringMistakes ?? [])
    .filter(mistake => mistake.standing === 'verified' && mistake.moduleId === placement.module.id)
    .map(mistake => ({ moduleId: mistake.moduleId, kind: mistake.kind }))
  const sign = supportSign({
    planInForce: plan !== null,
    submissions: records.submissions,
    quizAnswers: records.quizAnswers,
    recurringMistakes,
    failureLimit: placement.course.failuresBeforeRevision,
    used,
  })
  return { sign, stateVersion: learning.stateVersion }
}

// Whether the check-in is stale by the time it would be released: the State version or the
// sign changed, or the student has a Submission, a message or a module or exercise change
// since the turn's activity baseline.
async function checkInIsStale(
  studentId: string,
  placement: Placement,
  quizStore: QuizAnswerStore,
  context: TeacherContext,
  sign: SupportSign,
  activityBaseline: number,
  options?: TurnOptions,
): Promise<boolean> {
  const fresh = await supportSignFor(studentId, placement, quizStore, options)
  if (fresh.stateVersion !== context.learning.stateVersion) return true
  if (!fresh.sign || !sameRecordedSign(recordedSign(fresh.sign), recordedSign(sign))) return true
  const events = await options?.activity?.forStudent(studentId) ?? []
  return events.slice(activityBaseline).some(event => activitySaysStale(event, placement))
}

function sameRecordedSign(left: RecordedSign, right: RecordedSign): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

// A Submission, a message, or a move to another module or exercise since the turn began.
function activitySaysStale(event: ActivityRow, placement: Placement): boolean {
  if (event.type === 'submitted' || event.type === 'message_sent') return true
  if (event.type === 'module_opened' || event.type === 'returned') {
    const moduleId = typeof event.payload.moduleId === 'string' ? event.payload.moduleId : event.moduleId
    const exerciseId = typeof event.payload.exerciseId === 'string' ? event.payload.exerciseId : null
    return (moduleId !== null && moduleId !== placement.module.id)
      || (exerciseId !== null && exerciseId !== placement.exercise.id)
  }
  return false
}

function isRecordedSign(value: unknown): value is RecordedSign {
  return typeof value === 'object' && value !== null && 'kind' in value
}

// Whether the student has been quiet since the Teacher last checked in: the last
// check-in is ended by any activity of theirs after it, going quiet again aside.
async function quietPeriodOpen(studentId: string, options?: TurnOptions): Promise<boolean> {
  const events = await options?.activity?.forStudent(studentId) ?? []
  const lastCheckIn = events.findLastIndex(event => event.type === 'idle_check_in')
  if (lastCheckIn === -1) return true
  return events.slice(lastCheckIn + 1).some(event => event.type !== 'went_idle' && event.type !== 'idle_check_in')
}

// A proposing turn is allowed when no allowance is in use, or when this student still has one of
// the 60 turns for the Hanoi calendar day. The reservation happens before any agent is called.
async function proposingTurnAllowed(studentId: string, options?: TurnOptions): Promise<boolean> {
  if (!options?.dailyTurns) return true
  return options.dailyTurns.take(studentId, hanoiCalendarDay(options.now?.() ?? new Date()))
}

// A Co-learner model call is allowed when no allowance is in use, or when this student still has
// one of the day's calls. The reservation is separate from the Teacher's proposing turns.
async function coLearnerCallAllowed(studentId: string, options?: TurnOptions): Promise<boolean> {
  if (!options?.coLearnerAllowance) return true
  try {
    return await options.coLearnerAllowance.take(studentId, hanoiCalendarDay(options.now?.() ?? new Date()))
  }
  catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    console.error(`Could not reserve a Co-learner call: ${message}`)
    return false
  }
}

// The failed Submission, failed Run or wrong Quiz answer this turn can analyse, or nothing.
function evidenceForAnalysis(seen: SeenWork, options?: TurnOptions): EvidenceAnalysis | null {
  if (seen.activityAnalysis) return seen.activityAnalysis
  if (seen.submissionEvidenceRef && options?.submissions) {
    return { source: 'submission', evidenceRef: seen.submissionEvidenceRef }
  }
  return null
}

// The Teacher's day is full, so the notice returns at once and the analysis runs afterwards.
async function scheduleAnalysisAfterNotice(
  studentId: string,
  placement: Placement,
  standing: CourseStanding,
  seen: SeenWork,
  store: ConversationStore,
  quizStore: QuizAnswerStore,
  options?: TurnOptions,
): Promise<void> {
  const coLearner = options?.coLearner
  if (!coLearner) return
  const evidence = evidenceForAnalysis(seen, options)
  const chat = seen.chatAnalysis
  if (!evidence && !chat) return
  const turnId = crypto.randomUUID()
  // The reservation and the model call both happen after the notice, so a slow or failed
  // allowance read cannot hold the notice back.
  options?.deferAfterReply?.(async () => {
    const context = await teacherContext(studentId, placement, standing, store, quizStore, seen, options)
    const scope = { studentId, courseId: placement.course.id, moduleId: placement.module.id, exercise: placement.exercise }
    if (evidence && await coLearnerCallAllowed(studentId, options)
      && !(await queuedLearningEvent('evidence', studentId, placement, evidence, turnId, context.learning.stateVersion, options))) {
      await coLearner.analyseEvidence(scope, evidence, coLearnerRequest(studentId, turnId, placement, standing, context, options))
    }
    if (chat && await coLearnerCallAllowed(studentId, options)) {
      const chatTurnId = evidence ? crypto.randomUUID() : turnId
      if (!(await queuedLearningEvent('message', studentId, placement, chat, chatTurnId, context.learning.stateVersion, options))) {
        await coLearner.analyseMessage(scope, chat, coLearnerRequest(studentId, chatTurnId, placement, standing, context, options))
      }
    }
  })
}

// An accepted snapshot is recorded first, then its draft is analysed after the response under the
// Co-learner's own allowance. The draft lives only in this call and is never stored (ADR 0022).
function scheduleSnapshotAnalysis(
  studentId: string,
  placement: Placement,
  standing: CourseStanding,
  code: string,
  proof: Extract<DiagnosticActivity, { source: 'snapshot' }>,
  store: ConversationStore,
  quizStore: QuizAnswerStore,
  options?: TurnOptions,
): void {
  options?.deferAfterReply?.(async () => {
    if (!(await coLearnerCallAllowed(studentId, options))) return
    const context = await teacherContext(studentId, placement, standing, store, quizStore, noSeenWork(), options)
    await options?.coLearner?.analyseEvidence(
      { studentId, courseId: placement.course.id, moduleId: placement.module.id, exercise: placement.exercise },
      { proof, code },
      coLearnerRequest(studentId, crypto.randomUUID(), placement, standing, context, options),
    )
  })
}

// Chat analysis follows the reply whenever the Co-learner's allowance permits, including when the
// Teacher stayed quiet or the reply failed.
async function scheduleChatAnalysis(
  studentId: string,
  placement: Placement,
  standing: CourseStanding,
  seen: SeenWork,
  context: TeacherContext,
  turnId: string,
  options?: TurnOptions,
): Promise<void> {
  const coLearner = options?.coLearner
  const chat = seen.chatAnalysis
  if (!coLearner || !chat) return
  options?.deferAfterReply?.(async () => {
    if (!(await coLearnerCallAllowed(studentId, options))) return
    if (await queuedLearningEvent('message', studentId, placement, chat, turnId, context.learning.stateVersion, options)) return
    await coLearner.analyseMessage(
      { studentId, courseId: placement.course.id, moduleId: context.moduleId, exercise: placement.exercise },
      chat,
      coLearnerRequest(studentId, turnId, placement, standing, context, options),
    )
  })
}

// Sends a Learning event when the Asynchronous Co-learner is on. Only a failed Submission and a
// chat message are queued: both are named by an id the worker can read back. Run, Quiz answer and
// snapshot evidence carries what it analyses with it, so it stays in the turn. False when the
// switch is off, the evidence is not queueable, or the send failed, and the caller analyses here.
async function queuedLearningEvent(
  kind: LearningEvent['kind'],
  studentId: string,
  placement: Placement,
  work: EvidenceAnalysis | ChatAnalysis,
  turnId: string,
  stateVersion: string | undefined,
  options?: TurnOptions,
): Promise<boolean> {
  const queue = options?.learningEvents
  if (!queue) return false
  const evidenceRef = 'message' in work ? work.message.id : 'source' in work ? work.evidenceRef : null
  if (!evidenceRef) return false
  try {
    await queue.send({
      id: crypto.randomUUID(),
      kind,
      studentId,
      courseId: placement.course.id,
      moduleId: placement.module.id,
      exerciseId: placement.exercise.id,
      evidenceRef,
      turnId,
      stateVersion: stateVersion ?? null,
      schemaVersion: learningEventSchemaVersion,
      createdAt: (options?.now?.() ?? new Date()).toISOString(),
    })
    return true
  }
  catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    console.error(`Could not send the Learning event, so it is analysed in the turn: ${message}`)
    return false
  }
}

// How long a turn waits for a queued Submission's analysis, how often it looks, and how recent a
// failed Submission must be to count as still queued. An older one was processed, is dead, or was
// never sent, and the turn does not wait for it.
const defaultPendingEvidenceWaitMs = 3_000
const pendingEvidencePollMs = 100
const pendingEvidenceWindowMs = 60_000

// The accepted analysis of a queued Submission once the worker stores its run, or null when it
// stores none within the wait, the analysis was blocked, or the run store cannot be polled.
async function awaitQueuedAnalysis(studentId: string, courseId: string, evidenceRef: string, options?: TurnOptions): Promise<MistakeAnalysis | null> {
  const runFor = options?.analysisRuns?.runFor
  if (!options?.learningEvents || !runFor) return null
  const deadline = Date.now() + (options.pendingEvidenceWaitMs ?? defaultPendingEvidenceWaitMs)
  while (Date.now() < deadline) {
    try {
      const run = await runFor(studentId, courseId, 'submission', evidenceRef, AbortSignal.timeout(Math.max(1, deadline - Date.now())))
      if (run) return run.analysis
    }
    catch {
      return null
    }
    await new Promise(resolve => setTimeout(resolve, Math.min(pendingEvidencePollMs, Math.max(0, deadline - Date.now()))))
  }
  return null
}

// Waits for the student's latest failed Submission in this module when it is recent and has no
// run yet. Other modules and other students never delay the turn.
async function awaitPendingSubmission(studentId: string, placement: Placement, options?: TurnOptions): Promise<void> {
  if (!options?.learningEvents || !options.analysisRuns?.runFor || !options.submissions) return
  const now = (options.now?.() ?? new Date()).getTime()
  let latest: StoredSubmission | undefined
  try {
    latest = (await options.submissions.forStudent(studentId))
      .filter(row => row.moduleId === placement.module.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
  }
  catch {
    return
  }
  if (!latest || latest.outcome !== 'failed' || now - Date.parse(latest.createdAt) > pendingEvidenceWindowMs) return
  await awaitQueuedAnalysis(studentId, placement.course.id, latest.id, options)
}

// The placement, standing and quiz store a Learning event is about, read back from the records.
async function learningEventPlacement(event: LearningEvent, options: TurnOptions) {
  // The stores are bound to one course; an event for another cannot be read through them.
  if (options.courseId && event.courseId !== options.courseId) throw new Error('The Learning event names a course this worker does not serve.')
  const course = await (options.courses ?? createMemoryCourseStore()).course(event.courseId)
  const module = studyModule(course, event.moduleId)
  const exercise = module?.exercises.find(item => item.id === event.exerciseId)
  if (!module || !exercise) throw new UnknownExerciseError()
  const placement: Placement = { course, module, exercise }
  const quizStore = options.quizAnswers ?? createMemoryQuizAnswerStore()
  const rows = await (options.evidence ?? createMemoryEvidenceStore(quizStore.observationsForStudent)).forStudent(event.studentId)
  const unlocked = [...(await options.unlocks?.forStudent(event.studentId) ?? []), ...legacyUnlocksFor(course, rows)]
  return { placement, standing: standingFor(estimateCourse(course, rows, unlocked), module.id), quizStore }
}

// Whether a proactive intervention (Spec 06) produced from a Learning event may still be
// delivered (ADR 0025). The worker delivers none today; any it comes to deliver calls this first.
// The situation is read again from the records, not from the event: the student must not have
// asked anything, passed the exercise, moved to another exercise or been checked in on in this
// module since the event was created, so an older event that arrives late, or the same event
// delivered twice, finds the newer activity and delivers nothing. The Support sign is then
// chosen again from the current state, whatever State version the event carried; none means no
// intervention.
export async function learningEventInterventionEligible(event: LearningEvent, store: ConversationStore, options: TurnOptions): Promise<boolean> {
  // A student who switched Teacher check-ins off is never spoken to unasked, whichever path
  // would have spoken (Spec 06). The rollback flag still leaves the plan-only sign in force.
  if (!(await teacherCheckInsFor(options, event.studentId))) return false
  const { placement, quizStore } = await learningEventPlacement(event, options)
  const since = Date.parse(event.createdAt)
  const later = (await options.activity?.forStudent(event.studentId) ?? []).filter(row => Date.parse(row.time) > since)
  const passed = (row: ActivityRow) => row.type === 'submitted' && row.moduleId === event.moduleId
    && typeof row.payload.testsTotal === 'number' && row.payload.testsPassed === row.payload.testsTotal
  if (later.some(row => row.type === 'message_sent' || passed(row) || (row.type === 'idle_check_in' && row.moduleId === event.moduleId))) return false
  const point = await store.resumePoint(event.studentId)
  if (point && (canonicalModuleId(point.moduleId) !== event.moduleId || point.exerciseId !== event.exerciseId)) return false
  return (await supportSignFor(event.studentId, placement, quizStore, options)).sign !== null
}

// The worker's analysis of one Learning event: the placement, standing and Learning context are
// read back from the records, and the same Co-learner call as the turn's writes the same run and
// decision. A read that fails throws, so the queue delivers the event again.
export async function analyseLearningEvent(event: LearningEvent, store: ConversationStore, options: TurnOptions): Promise<void> {
  const coLearner = options.coLearner
  if (!coLearner) throw new Error('The Co-learner is unavailable.')
  const { studentId } = event
  const { placement, standing, quizStore } = await learningEventPlacement(event, options)
  const { course, module, exercise } = placement
  const scope = { studentId, courseId: course.id, moduleId: module.id, exercise }
  if (event.kind === 'evidence') {
    const context = await teacherContext(studentId, placement, standing, store, quizStore, noSeenWork(), options)
    await coLearner.analyseEvidence(scope, { source: 'submission', evidenceRef: event.evidenceRef },
      { ...coLearnerRequest(studentId, event.turnId, placement, standing, context, options), throwOnStorageFailure: true })
    return
  }
  const message = (await store.messages(studentId, module.id)).find(item => item.id === event.evidenceRef)
  if (!message?.createdAt) throw new Error('The Learning event names a message that is not stored.')
  const chat: ChatAnalysis = {
    message: { source: 'student_message', id: message.id, studentId, courseId: course.id, moduleId: module.id, exerciseId: exercise.id },
    time: message.createdAt,
    text: message.text.slice(0, 4_096),
  }
  const context = await teacherContext(studentId, placement, standing, store, quizStore, { ...noSeenWork(), chatAnalysis: chat }, options)
  await coLearner.analyseMessage(scope, chat, { ...coLearnerRequest(studentId, event.turnId, placement, standing, context, options), throwOnStorageFailure: true })
}

function coLearnerRequest(
  studentId: string,
  turnId: string,
  placement: Placement,
  standing: CourseStanding,
  context: TeacherContext,
  options?: TurnOptions,
) {
  return {
    turnId,
    weakSpotCount: weakSpotCountFor(context),
    recordDecision: coLearnerDecisionRecorder(studentId, turnId, placement, standing, context.learning.learningPattern, options),
  }
}

function hanoiCalendarDay(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const part = (type: Intl.DateTimeFormatPartTypes) => {
    const value = parts.find(item => item.type === type)?.value
    if (!value) throw new Error('The Hanoi calendar day could not be read.')
    return value
  }
  return `${part('year')}-${part('month')}-${part('day')}`
}

async function* introduceModule(
  studentId: string,
  placement: Placement,
  standing: CourseStanding,
  store: ConversationStore,
  quizStore: QuizAnswerStore,
  agents: Agents,
  flags: TurnFlags,
  options?: TurnOptions,
): AsyncGenerator<InnerEvent> {
  if (!(await proposingTurnAllowed(studentId, options))) {
    flags.notice = dailyTurnLimitNotice
    yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, 'learn', options) }
    return
  }
  const seen = noSeenWork()
  const context = await teacherContext(studentId, placement, standing, store, quizStore, seen, options)

  const snapshot = turnSnapshot(placement, standing, '', context, seen, options)
  const tools = teacherTools(studentId, placement, standing, options)
  let proposal: Move | null = null
  try {
    const move = await agents.teacher.propose(context, tools)
    if (move?.type !== 'request_plan' && move?.type !== 'propose_plan') proposal = move
  }
  catch (cause) {
    logModelFailure('teacher propose', cause)
    yield {
      type: 'state',
      state: await redrawWithTrace(studentId, placement, standing, store, quizStore, 'learn', verifyShieldTrace(null, undefined, snapshot), options, context.learning.learningPattern),
    }
    return
  }
  const gate = responseGateFor(snapshot, placement, await openQuizQuestion(studentId, placement, quizStore, seen))
  const proposed = proposal ? { agent: 'teacher' as const, move: proposal } : null
  const proposedVerdict = proposed ? ruleMove(proposed, gate, options) : undefined
  const trace = verifyShieldTrace(proposal, proposedVerdict, snapshot)
  const teaching = Boolean(proposal && isTeachingMove(proposal))
  const introduction = teaching
    ? null
    : { agent: 'teacher' as const, move: { type: 'explain_concept' as const, scope: placement.module.id } }
  const introductionVerdict = introduction ? ruleMove(introduction, gate, options) : undefined
  // The move ruled to be spoken, and that ruling as recorded: once the introduction's words
  // are ruled, the recorded ruling holds the Response package's checks too.
  const spokenMove = teaching ? proposedVerdict : introductionVerdict
  let spokenRecord = spokenMove
  // Held until the decisions are recorded, as before the gate.
  const spokenEvents: InnerEvent[] = []
  if (spokenMove?.decision === 'allow' && spokenMove.move && isTeachingMove(spokenMove.move)) {
    yield { type: 'progress', stage: 'checking' }
    const text = await renderTeacherReply(agents, context, spokenMove.move)
    if (text) {
      const ruled = ruleTeacherPackage({ reply: text, readingSuggestion: null, gate, options })
      spokenRecord = packageVerdict(spokenMove, ruled)
      for await (const event of releaseTeacherReply({ studentId, placement, store, move: spokenMove.move, text, ruled })) spokenEvents.push(event)
    }
  }
  else if (gateFailed(spokenMove)) {
    await rememberTeacherCouldNotAnswer(studentId, placement, store)
    spokenEvents.push({ type: 'text', author: 'teacher', delta: teacherFallback })
  }
  const recorded = (verdict: Verdict) => verdict === spokenMove && spokenRecord ? spokenRecord : verdict
  await recordDecisions({
    studentId,
    ruled: [
      ...(proposed && proposedVerdict ? [{ proposal: proposed, verdict: recorded(proposedVerdict) }] : []),
      ...(introduction && introductionVerdict ? [{ proposal: introduction, verdict: recorded(introductionVerdict) }] : []),
    ],
    snapshot,
    masteryThreshold: placement.course.masteryThreshold,
    decisions: options?.decisions,
    teacherTools: tools,
    codeVersion: options?.codeVersion,
    courseHistoryId: options?.courseHistoryId,
    moduleId: placement.module.id,
    learningPattern: context.learning.learningPattern,
    stateVersion: context.learning.stateVersion,
  })

  // A redirect is fixed text, released without the gate.
  if (spokenMove?.move?.type === 'redirect_to_module') {
    const text = redirectText(placement.course, spokenMove.move.scope, snapshot.moduleId)
    yield { type: 'text', author: 'teacher', delta: text }
    await speakRedirect(studentId, placement, store, text)
  }
  else yield* spokenEvents

  yield { type: 'state', state: await redrawWithTrace(studentId, placement, standing, store, quizStore, 'learn', trace, options, context.learning.learningPattern) }
}

// The Planning brief for this plan or revision: verified records across every
// unlocked module, as findings the plan's steps can give as their reasons.
async function planningBriefFor(
  studentId: string,
  placement: Placement,
  standing: CourseStanding,
  quizStore: QuizAnswerStore,
  options: TurnOptions | undefined,
  pattern: LearningPattern,
): Promise<PlanningBrief> {
  const unlocked = new Set(standing.unlockedModuleIds)
  const modules: BriefModule[] = []
  for (const module of placement.course.modules) {
    if (!unlocked.has(module.id)) continue
    const content = placement.course.studyModules.find(item => item.id === module.id)
    if (!content) continue
    modules.push({
      id: module.id,
      name: module.name,
      exercises: content.exercises.map(exercise => ({ id: exercise.id, title: exercise.title })),
      quiz: content.quiz.map(question => ({ id: question.id, prompt: question.prompt })),
    })
  }
  const quizAnswers = (await Promise.all(modules.map(async module =>
    (await quizStore.forStudentModule(studentId, module.id))
      .map(row => ({ moduleId: module.id, questionId: row.questionId, correct: row.correct })))))
    .flat()
  const activity = (await options?.activity?.forStudent(studentId)) ?? []
  const approaches = activity.flatMap((event) => {
    if (event.type !== 'approach_written') return []
    const moduleId = typeof event.payload.moduleId === 'string' ? event.payload.moduleId : event.moduleId
    const exerciseId = typeof event.payload.exerciseId === 'string' ? event.payload.exerciseId : null
    if (!moduleId || !exerciseId || !unlocked.has(moduleId)) return []
    return [{ moduleId, exerciseId }]
  })
  // The brief from the student's verified records across the unlocked modules.
  return buildPlanningBrief({
    modules,
    weakSpots: pattern.weakSpots.map(spot => ({ moduleId: spot.moduleId, targets: spot.targets })),
    quizAnswers,
    masteries: standing.masteries,
    masteryThreshold: placement.course.masteryThreshold,
    approaches,
  })
}

// The research a Teacher plan or revision decision was built beside: one finding
// per passage, telling where it sits. Empty when the plan had no passage behind it.
function researchFindingsForPlan(placement: Placement, passages: readonly ReadingSuggestion[]): ResearchFindings {
  return researchFindingsFor(passages.map(passage => ({
    moduleId: placement.module.id,
    moduleName: nameOfModule(placement.course, placement.module.id),
    passage,
  })))
}

// The brief as a Co-learner decision of its own, written before the Teacher is
// asked for a plan or a revision. Only staff read it.
async function recordPlanningBrief(
  studentId: string,
  turnId: string,
  placement: Placement,
  standing: CourseStanding,
  brief: PlanningBrief,
  pattern: LearningPattern,
  options?: TurnOptions,
): Promise<void> {
  const decisions = options?.decisions
  if (!decisions) return
  await decisions.append({
    ...turnFields('co_learner', studentId, turnId, placement, standing, pattern, options),
    outcome: 'ruled',
    proposedMove: planningBriefMove,
    verdict: 'allow',
    ruledMove: planningBriefMove,
    ruledScope: placement.module.id,
    ruleId: 'planning_brief_records',
    reasonCode: 'BRIEF_FROM_RECORDS',
    ruleChecks: [{ ruleId: 'planning_brief_records', passed: true, reasonCode: 'BRIEF_FROM_RECORDS' }],
    brief,
  })
}

// Has the Teacher propose a plan for the current module, unless one
// is already in force. The plan reaches the student only through the
// VerifyShield: a plan it blocks, or an answer that is not a plan, stores
// nothing. The plan changes no mastery: it reads the records and writes only
// the plan.
async function ensurePlan(
  studentId: string,
  placement: Placement,
  standing: CourseStanding,
  store: ConversationStore,
  quizStore: QuizAnswerStore,
  agents: Agents,
  options?: TurnOptions,
  work?: { context: TeacherContext, seen: SeenWork },
): Promise<LearningPlan | null> {
  const plans = options?.plans
  if (!plans) return null
  const existing = await plans.latest(studentId, placement.module.id)
  // A plan whose steps were all retired (ADR 0015) is no plan: a new one is proposed after it.
  if (existing && !existing.allStepsRetired) return existing

  const seen = work?.seen ?? noSeenWork()
  const context = work?.context ?? await teacherContext(studentId, placement, standing, store, quizStore, seen, options)
  // The Co-learner writes the brief the plan is built from, before the Teacher is asked for it.
  const turnId = crypto.randomUUID()
  const brief = await planningBriefFor(studentId, placement, standing, quizStore, options, context.learning.learningPattern)
  context.learning.planningBrief = brief
  context.researchFindings = researchFindingsForPlan(placement, (!context.research || context.research.stopReason === 'sufficient') && new Set(standing.unlockedModuleIds).has(placement.module.id)
    ? context.passages.map(passage => ({
      passageId: passage.id,
      documentTitle: passage.documentTitle,
      section: passage.section,
      page: passage.page,
    }))
    : [])
  await recordPlanningBrief(studentId, turnId, placement, standing, brief, context.learning.learningPattern, options)
  const snapshot = turnSnapshot(placement, standing, '', context, seen, options)
  let proposal: Move | null = null
  agents.teacher.takeUsage?.()
  const planStarted = Date.now()
  const planRun = (outcome: TeacherRunOutcome, verdict: Verdict | undefined) => recordTeacherRun(options, {
    turnId, studentId, courseId: placement.course.id, moduleId: placement.module.id, phase: 'plan',
    startedAt: new Date(planStarted).toISOString(), modelMs: Date.now() - planStarted,
    tokens: agents.teacher.takeUsage?.() ?? { input: null, output: null },
    outcome, verdict: verdict?.decision ?? null,
  })
  try {
    proposal = await agents.teacher.plan(context)
  }
  catch (cause) {
    logModelFailure('teacher plan', cause)
    await planRun('failed', undefined)
    return null
  }
  if (!proposal) {
    await planRun('quiet', undefined)
    return null
  }
  const proposed = { agent: 'teacher' as const, move: proposal }
  const verdict = ruleMove(proposed, responseGateFor(snapshot, placement, null), options)
  await planRun(verdict && verdict.decision !== 'block' ? 'ok' : 'quiet', verdict)
  await recordDecisions({
    studentId,
    ruled: verdict ? [{ proposal: proposed, verdict }] : [],
    snapshot,
    masteryThreshold: placement.course.masteryThreshold,
    decisions: options?.decisions,
    turnId,
    moduleId: placement.module.id,
    learningPattern: context.learning.learningPattern,
    stateVersion: context.learning.stateVersion,
    codeVersion: options?.codeVersion,
    courseHistoryId: options?.courseHistoryId,
    research: context.researchFindings,
  })
  if (!verdict || verdict.decision === 'block' || verdict.move?.type !== 'propose_plan') return null
  const plan: NewLearningPlan = {
    moduleId: placement.module.id,
    revision: (existing?.revision ?? 0) + 1,
    steps: withReadings(verdict.move.steps, context.researchFindings),
    currentStep: 0,
    agreedAt: null,
    trigger: null,
    decisionTurnId: turnId,
  }
  try {
    await plans.append(studentId, plan)
  }
  catch (cause) {
    // Another request can propose the same revision while the model is working.
    const latest = await plans.latest(studentId, placement.module.id)
    if (latest && latest.revision >= plan.revision) return latest
    throw cause
  }
  return plans.latest(studentId, placement.module.id)
}

// Each step's reading gains where its passage is, from the research findings the
// VerifyShield checked it against.
function withReadings(steps: readonly PlanStep[], research: ResearchFindings | null): PlanStep[] {
  return steps.map((step) => {
    if (!step.reading) return { ...step }
    const finding = research?.findings.find(item => item.record === passageRecord(step.reading!.passageId))
    return finding
      ? { ...step, reading: { passageId: step.reading.passageId, documentTitle: finding.documentTitle, section: finding.section, page: finding.page } }
      : { ...step, reading: { passageId: step.reading.passageId } }
  })
}

// A stored trigger list without the triggers since retired (ADR 0015), or null when none is left.
function currentTriggers(trigger: string | null): string | null {
  const current: readonly string[] = planTriggers
  return trigger?.split(',').filter(item => current.includes(item)).join(',') || null
}

// Marks a quiz answer and reports whether this call stored it, whether the
// choice submitted was correct, and whether it put a stored wrong answer right.
// The resume point is already settled on this module by viewPlacement, so a quiz
// answer writes nothing beyond its own ledger row and event message.
async function recordQuizAnswer(
  studentId: string,
  placement: Placement,
  store: ConversationStore,
  quizStore: QuizAnswerStore,
  event: QuizAnswerEvent,
): Promise<{ stored: boolean, correct: boolean, previousCorrect: boolean } | null> {
  const module = placement.module
  const index = canonicalModuleId(event.moduleId) === module.id
    ? module.quiz.findIndex(question => question.id === event.questionId)
    : -1
  const question = index >= 0 ? module.quiz[index] : undefined
  // A stray module id, an unknown question or an out-of-range choice marks
  // nothing and leaves the state as it was.
  if (!question || !isChoiceIndex(event.choice)) {
    return null
  }
  const correct = event.choice === question.correctIndex
  const recorded = await quizStore.record({
    studentId,
    moduleId: module.id,
    questionId: question.id,
    choice: event.choice,
    correct,
  })
  // The ledger row and the event message are written for the first answer only;
  // later choices the student makes to explore change neither.
  if (recorded.stored) {
    await store.appendMessage(studentId, module.id, {
      author: 'event',
      approvedMove: null,
      text: quizEventText(index + 1, event.choice, correct),
      exerciseId: placement.exercise.id,
    })
  }
  return { stored: recorded.stored, correct, previousCorrect: recorded.row.correct }
}

async function recordQuizPractice(
  studentId: string,
  placement: Placement,
  quizStore: QuizAnswerStore,
  event: QuizAnswerEvent,
  options: TurnOptions | undefined,
  analysisEnabled: boolean,
): Promise<{ resolved: boolean, retried: boolean, analysis?: ActivityAnalysis, activityUnavailable?: true } | undefined> {
  const { module, course } = placement
  const activity = options?.activity
  const eventId = event.practiceEventId
  if (!activity || !eventId || canonicalModuleId(event.moduleId) !== module.id || !isChoiceIndex(event.choice)) return
  const question = module.quiz.find(item => item.id === event.questionId)
  if (!question) return
  const first = (await quizStore.forStudentModule(studentId, module.id)).find(row => row.questionId === question.id)
  if (!first || first.correct || first.retry?.correct) return
  const correct = event.choice === question.correctIndex
  // The retry is evidence for mastery (ADR 0019), written before the activity row
  // so a failed activity write still leaves the ledger right.
  const { stored: retried } = await quizStore.recordRetry({
    studentId, moduleId: module.id, questionId: question.id, choice: event.choice, correct, eventId,
  })
  const previousCorrect = correct && await answeredBefore(options, studentId, course.id, module.id, question.id, first.correct)
  const saved = await recordQuizActivity(studentId, placement, event, correct, true, activity, eventId, analysisEnabled && !correct)
  if (saved === null) return { resolved: false, retried, activityUnavailable: true }
  if (saved !== 'stored') return { resolved: false, retried }
  return {
    retried,
    resolved: correct && !previousCorrect,
    analysis: analysisEnabled && !correct ? quizAnalysis(studentId, placement, event, eventId) : undefined,
  }
}

function recordQuizActivity(
  studentId: string,
  placement: Placement,
  event: QuizAnswerEvent,
  correct: boolean,
  repeat: boolean,
  activity: ActivityRecorder | undefined,
  eventId?: string,
  keepChoice = Boolean(eventId),
) {
  const entry: ActivityEvent = {
    studentId,
    courseId: placement.course.id,
    type: 'quiz_answered',
    payload: {
      moduleId: placement.module.id, questionId: event.questionId, correct,
      ...(repeat ? { repeat: true } : {}),
      ...(eventId ? { eventId } : {}),
      ...(keepChoice ? { choice: event.choice } : {}),
    },
  }
  return keepChoice ? recordDiagnosticActivity(activity, entry) : activity?.record(entry)
}

function quizAnalysis(studentId: string, placement: Placement, event: QuizAnswerEvent, eventId: string): ActivityAnalysis | undefined {
  const question = placement.module.quiz.find(item => item.id === event.questionId)
  if (!question || question.correctIndex === event.choice) return
  return {
    question,
    proof: {
      source: 'quiz_answer', id: eventId, studentId, courseId: placement.course.id, moduleId: placement.module.id,
      questionId: question.id, choice: event.choice, correct: false,
    },
  }
}

// The correctness the student's answer to this question stood at before this
// turn: the latest repeat event, or the stored first answer when there is none.
async function answeredBefore(
  options: TurnOptions | undefined,
  studentId: string,
  courseId: string,
  moduleId: string,
  questionId: string,
  storedCorrect: boolean,
): Promise<boolean> {
  const rows = await options?.activity?.forStudent(studentId) ?? []
  const latest = rows
    .filter(row => row.type === 'quiz_answered'
      && row.courseId === courseId
      && row.payload.moduleId === moduleId
      && row.payload.questionId === questionId
      && typeof row.payload.correct === 'boolean')
    .at(-1)
  return typeof latest?.payload.correct === 'boolean' ? latest.payload.correct : storedCorrect
}

// e.g. "Quiz 2: chose C, wrong". The number is the question's place in the
// module's quiz; the letter is the choice.
function quizEventText(number: number, choice: number, correct: boolean): string {
  return `Quiz ${number}: chose ${'ABCD'[choice]}, ${correct ? 'right' : 'wrong'}`
}

function turnSnapshot(
  placement: Placement,
  standing: CourseStanding,
  studentMessage: string,
  context: TeacherContext,
  seen: SeenWork,
  options?: TurnOptions,
): TurnSnapshot {
  return {
    moduleId: placement.module.id,
    exerciseId: placement.exercise.id,
    masteries: standing.masteries,
    unlockedModuleIds: standing.unlockedModuleIds,
    studentMessage,
    verifyShieldOn: options?.verifyShieldOn !== false,
    failedTest: seen.submission?.results.some(result => !result.passed) ?? false,
    wrongQuizAnswer: seen.quizAnswer !== null && !seen.quizAnswer.correct,
    highestHintRung: highestHintRung(context.conversation),
    planTargets: {
      materials: placement.module.materials.length,
      exerciseIds: placement.module.exercises.map(exercise => exercise.id),
      questionIds: placement.module.quiz.map(question => question.id),
    },
    planInForce: context.plan !== null,
    supportSign: seen.supportSign !== undefined,
    planTriggers: context.plan?.triggers ?? [],
    moduleWeakSpot: weakSpotFor(context.learning.learningPattern, placement.module.id),
    approachAwaitingTry: context.plan?.approachAwaitingTry ?? false,
    studyStepModuleId: context.studySuggestion?.moduleId ?? null,
    briefFindings: context.learning.planningBrief?.findings.map(finding => ({ ...finding })) ?? [],
    briefRecords: [...(context.learning.planningBrief?.records ?? [])],
    researchFindings: context.researchFindings.findings.map(finding => ({ id: finding.id, record: finding.record, moduleId: finding.moduleId })),
  }
}

// The highest hint rung already approved in this module's conversation, 0 if
// none. The rung is read back from the move stored with each teacher message;
// only the teacher climbs the ladder, so other authors are not counted.
function highestHintRung(
  conversation: readonly { author: string, approvedMove: string | null }[],
): number {
  let highest = 0
  for (const message of conversation) {
    if (message.author !== 'teacher') continue
    const match = /^hint_level_(\d+)$/.exec(message.approvedMove ?? '')
    if (match) {
      const rung = Number(match[1])
      if (rung > highest) highest = rung
    }
  }
  return highest
}

async function speakRedirect(
  studentId: string,
  placement: Placement,
  store: ConversationStore,
  text: string,
): Promise<void> {
  await store.appendMessage(studentId, placement.module.id, {
    author: 'teacher',
    approvedMove: 'redirect_to_module',
    text,
    exerciseId: placement.exercise.id,
  })
}

function isTeachingMove(move: Move): boolean {
  return move.type === 'explain_concept' || move.type === 'answer_question'
}

type QuizQuestion = Placement['module']['quiz'][number]

// What the VerifyShield rules the Teacher's Response package against on this turn.
function responseGateFor(snapshot: TurnSnapshot, placement: Placement, openQuestion: QuizQuestion | null, handed: readonly string[] = []): ResponsePackageGate {
  return {
    snapshot,
    roleTable,
    course: placement.course.scope,
    handed,
    referenceSolution: placement.exercise.referenceSolution,
    quizOption: openQuestion ? { text: openQuestion.choices[openQuestion.correctIndex]!, index: openQuestion.correctIndex } : null,
  }
}

// The Quiz question the student is on: the one answered this turn, else the first of the
// module's questions not yet solved. Its correct option is screened on every gated reply.
async function openQuizQuestion(studentId: string, placement: Placement, quizStore: QuizAnswerStore, seen: SeenWork): Promise<QuizQuestion | null> {
  const quiz = placement.module.quiz
  const answered = seen.quizAnswer && quiz.find(item => item.id === seen.quizAnswer?.questionId)
  if (answered) return answered
  const rows = await quizStore.forStudentModule(studentId, placement.module.id)
  const solved = new Set(rows.filter(row => row.correct || row.retry?.correct).map(row => row.questionId))
  return quiz.find(item => !solved.has(item.id)) ?? null
}

// The check recorded when the gate itself throws: the package is blocked.
const gateFailedCheck: RuleCheck = { ruleId: 'response_package', passed: false, reasonCode: 'GATE_FAILED' }

function logGateFailure(cause: unknown): void {
  console.error(`The VerifyShield could not rule the Response package: ${cause instanceof Error ? cause.message : String(cause)}`)
}

// The VerifyShield's ruling on a rendered reply and its reading suggestion. It fails
// closed: a gate that throws returns null, which withholds the reply.
function ruleTeacherPackage(ruling: {
  reply: string
  readingSuggestion: { passageId: string } | null
  gate: ResponsePackageGate
  options?: TurnOptions
}): ResponsePackageVerdict | null {
  try {
    return (ruling.options?.responseGate ?? ruleResponsePackage)(
      { move: null, reply: ruling.reply, readingSuggestion: ruling.readingSuggestion },
      ruling.gate,
    )
  }
  catch (cause) {
    logGateFailure(cause)
    return null
  }
}

// The Teacher's move ruled as a Response package that holds only the move: the move is
// ruled before the Teacher renders it. It fails closed: a gate that throws blocks the move
// with GATE_FAILED, and the turn speaks the could-not-answer message.
function ruleMove(proposal: Proposal, gate: ResponsePackageGate, options?: TurnOptions): Verdict | undefined {
  try {
    return (options?.responseGate ?? ruleResponsePackage)({ move: proposal, reply: null, readingSuggestion: null }, gate).move ?? undefined
  }
  catch (cause) {
    logGateFailure(cause)
    return { agent: proposal.agent, decision: 'block', move: null, ruleId: gateFailedCheck.ruleId, reasonCode: gateFailedCheck.reasonCode, ruleChecks: [gateFailedCheck] }
  }
}

function gateFailed(verdict: Verdict | undefined): boolean {
  return verdict?.decision === 'block' && verdict.reasonCode === gateFailedCheck.reasonCode
}

// Releases a rendered reply once its Response package is ruled: an approved reply is stored
// (with its reading card) and yielded whole; a blocked one is discarded, never stored,
// recorded or regenerated, and the could-not-answer message goes out instead.
async function* releaseTeacherReply(release: {
  studentId: string
  placement: Placement
  store: ConversationStore
  move: Move
  text: string
  ruled: ResponsePackageVerdict | null
  card?: ReadingSuggestion | null
}): AsyncGenerator<InnerEvent, boolean> {
  const { studentId, placement, store } = release
  if (release.ruled?.decision === 'allow') {
    await store.appendMessage(studentId, placement.module.id, {
      author: 'teacher',
      approvedMove: moveKey(release.move),
      text: release.text,
      exerciseId: placement.exercise.id,
      ...(release.card ? { readingSuggestion: release.card } : {}),
    })
    yield { type: 'text', author: 'teacher', delta: release.text }
    return true
  }
  await rememberTeacherCouldNotAnswer(studentId, placement, store)
  yield { type: 'text', author: 'teacher', delta: teacherFallback }
  return false
}

// The Teacher's words for the ruled move, buffered whole: nothing reaches the student
// before the VerifyShield rules the Response package.
async function renderTeacherReply(agents: Agents, context: TeacherContext, move: Move): Promise<string | null> {
  let text = ''
  try {
    for await (const delta of agents.teacher.render(context, move)) text += delta
  }
  catch (cause) {
    logModelFailure('teacher render', cause)
    return null
  }
  return text.trim().length > 0 ? text : null
}

// The Teacher's decision once its Response package is ruled: the package's checks join the
// move's, and a blocked package, or a gate that failed, blocks the decision.
function packageVerdict(verdict: Verdict, ruled: ResponsePackageVerdict | null): Verdict {
  const checks = ruled?.ruleChecks ?? [gateFailedCheck]
  const ruleChecks = [...verdict.ruleChecks, ...checks]
  if (ruled?.decision === 'allow') return { ...verdict, ruleChecks }
  const deciding = checks.find(check => !check.passed) ?? gateFailedCheck
  return { ...verdict, decision: 'block', move: null, ruleId: deciding.ruleId, reasonCode: deciding.reasonCode, ruleChecks }
}

async function* answerMessage(
  studentId: string,
  placement: Placement,
  standing: CourseStanding,
  seen: SeenWork,
  store: ConversationStore,
  quizStore: QuizAnswerStore,
  agents: Agents,
  studentMessage: string,
  flags: TurnFlags,
  options?: TurnOptions,
): AsyncGenerator<InnerEvent> {
  if (!(await proposingTurnAllowed(studentId, options))) {
    flags.notice = dailyTurnLimitNotice
    await scheduleAnalysisAfterNotice(studentId, placement, standing, seen, store, quizStore, options)
    yield { type: 'state', state: await redraw(studentId, placement, standing, store, quizStore, null, options) }
    return
  }
  // A failed Submission in this module whose Learning event the worker has not finished yet is
  // waited for, at most 3 s, so the Teacher does not teach from stale evidence (ADR 0025).
  if (!seen.submission) await awaitPendingSubmission(studentId, placement, options)
  const context = await teacherContext(studentId, placement, standing, store, quizStore, seen, options)
  // A check-in is dropped if the student acted since the turn began. The baseline is taken
  // before any model call, so only activity that arrives during the turn counts.
  const activityBaseline = seen.supportSign ? (await options?.activity?.forStudent(studentId) ?? []).length : 0
  const turnId = crypto.randomUUID()
  let analysisUnavailable = false
  const coLearner = options?.coLearner
  if ((seen.submission || seen.activityAnalysis || seen.quizAnswer?.correct === false) && coLearner) {
    const evidence = evidenceForAnalysis(seen, options)
    analysisUnavailable = seen.quizAnswer?.correct === false && !evidence
    if (evidence && !(await coLearnerCallAllowed(studentId, options))) analysisUnavailable = true
    else if (evidence && await queuedLearningEvent('evidence', studentId, placement, evidence, turnId, context.learning.stateVersion, options)) {
      // The worker analyses it. The turn waits at most 3 s for the run, then answers from the
      // Learning context as it stands.
      const evidenceRef = 'source' in evidence ? evidence.evidenceRef : null
      const analysis = evidenceRef ? await awaitQueuedAnalysis(studentId, placement.course.id, evidenceRef, options) : null
      if (analysis) context.learning.mistakeAnalysis = analysis
    }
    else if (evidence) {
      yield { type: 'progress', stage: 'analysing' }
      const analysis = await coLearner.analyseEvidence(
        { studentId, courseId: placement.course.id, moduleId: context.moduleId, exercise: placement.exercise },
        evidence,
        coLearnerRequest(studentId, turnId, placement, standing, context, options),
      )
      if (analysis) context.learning.mistakeAnalysis = analysis
      else analysisUnavailable = true
    }
    context.learning.analysisUnavailable = analysisUnavailable
    yield { type: 'progress', stage: 'answering' }
  }
  // A brief is built before the Teacher proposes whenever the plan has a trigger,
  // so the revision can quote it. It is stored only when the Teacher actually
  // revises the plan, so a turn that answers a question writes none.
  let brief: PlanningBrief | null = null
  let research: ResearchFindings | undefined
  if (context.plan && context.plan.triggers.length > 0) {
    // The plan in force's readings become this turn's research findings, so a
    // revision can keep the reading on a materials step it leaves unchanged.
    const readings = context.plan.steps.flatMap(step => step.reading ? [{ ...step.reading }] : [])
    brief = await planningBriefFor(studentId, placement, standing, quizStore, options, context.learning.learningPattern)
    context.learning.planningBrief = brief
    context.researchFindings = researchFindingsForPlan(placement, readings)
    research = context.researchFindings
  }
  const tools = teacherTools(studentId, placement, standing, options)
  agents.teacher.takeUsage?.()
  const teacherStarted = Date.now()
  const teacherSettled = await settleCall(agents.teacher.propose(context, tools))
  const proposal = teacherSettled.status === 'fulfilled' ? teacherSettled.value : null
  const canRequestPlan = Boolean(studentMessage && options?.plans && !context.plan)
  const teacherMove = proposal?.type === 'propose_plan' || (proposal?.type === 'request_plan' && !canRequestPlan) ? null : proposal
  const snapshot = turnSnapshot(placement, standing, studentMessage, context, seen, options)
  const teacherProposals = teacherMove ? [{ agent: 'teacher' as const, move: teacherMove }] : []
  const openQuestion = await openQuizQuestion(studentId, placement, quizStore, seen)
  const gate = responseGateFor(snapshot, placement, openQuestion)
  const teacherVerdicts = teacherProposals.flatMap(proposal => ruleMove(proposal, gate, options) ?? [])
  const teacherVerdict = teacherVerdicts.find(verdict => verdict.agent === 'teacher')
  const quizAnswer = seen.quizAnswer
  const quizQuestion = quizAnswer ? openQuestion : null
  // The paths that render the Teacher's words. Their decision is recorded once the
  // Response package is ruled, so its rule checks hold the package's checks too.
  const renders = !(analysisUnavailable && (!teacherVerdict?.move || teacherVerdict.decision === 'block'))
    && teacherSettled.status !== 'rejected'
    && teacherVerdict?.move?.type !== 'redirect_to_module'
    && (teacherVerdict?.decision === 'allow' || teacherVerdict?.decision === 'downgrade')
    && Boolean(teacherVerdict.move) && teacherVerdict.move?.type !== 'request_plan'
  const recordTeacherDecision = (verdicts: Verdict[]) => recordDecisions({
    studentId,
    ruled: ruledPairs(teacherProposals, verdicts),
    snapshot,
    masteryThreshold: placement.course.masteryThreshold,
    decisions: options?.decisions,
    teacherTools: tools,
    turnId,
    codeVersion: options?.codeVersion,
    courseHistoryId: options?.courseHistoryId,
    moduleId: placement.module.id,
    learningPattern: context.learning.learningPattern,
    research,
    stateVersion: context.learning.stateVersion,
  })
  if (!renders) await recordTeacherDecision(teacherVerdicts)
  const planRequested = teacherVerdict?.decision !== 'block' && teacherVerdict?.move?.type === 'request_plan'
    && teacherVerdict.move.scope === placement.module.id
  if (teacherVerdict && teacherVerdict.decision !== 'block' && teacherVerdict.move?.type === 'revise_plan') {
    if (brief) await recordPlanningBrief(studentId, turnId, placement, standing, brief, context.learning.learningPattern, options)
    await reviseTurnPlan(studentId, placement, quizStore, context, teacherVerdict.move.steps, turnId, options)
  }

  let teacherReplied = false
  let renderFailed = false
  let packageBlocked = false
  // Set when a check-in is dropped as stale: nothing is released and no message is appended.
  let checkInStale = false
  // The Teacher verdict as recorded: once a package is ruled, it holds the package's checks.
  let recordedVerdict = teacherVerdict
  // Set when the Teacher retrieved at least one passage this turn: a concept
  // question with reading behind it, a first sign for a plan.
  let retrieved = false
  if (analysisUnavailable && (!teacherVerdict?.move || teacherVerdict.decision === 'block')) {
    if (teacherSettled.status === 'rejected') logModelFailure('teacher propose', teacherSettled.reason)
    const failedIndex = seen.submission?.results.findIndex(test => !test.passed) ?? -1
    const test = seen.submission?.results[failedIndex]
    const feedback = quizQuestion && quizAnswer
      ? quizQuestion.choiceFeedback?.[quizAnswer.choice as 0 | 1 | 2 | 3]
      : test && submissionCheckForResult(placement.exercise.tests, test, failedIndex)?.feedback
    const guidance = quizQuestion
      ? quizReviewFallback
      : seen.submission
        ? 'Start with the first failed check. Compare the expected result with what your code produced.'
        : runReviewFallback
    const text = `${guidance}${feedback ? `\n\nLecturer feedback: ${feedback}` : ''}`
    yield { type: 'text', author: 'teacher', delta: text }
    await store.appendMessage(studentId, placement.module.id, {
      author: 'teacher', approvedMove: null, text, exerciseId: placement.exercise.id,
    })
  }
  else if (teacherSettled.status === 'rejected') {
    logModelFailure('teacher propose', teacherSettled.reason)
    await rememberTeacherCouldNotAnswer(studentId, placement, store)
  }
  else if (gateFailed(teacherVerdict)) {
    packageBlocked = true
    await rememberTeacherCouldNotAnswer(studentId, placement, store)
    yield { type: 'text', author: 'teacher', delta: teacherFallback }
  }
  else if (teacherVerdict?.move?.type === 'redirect_to_module') {
    const scope = teacherVerdict.move.scope
    const text = teacherVerdict.reasonCode === 'PLAN_REQUEST_OTHER_MODULE'
      ? `Open ${nameOfModule(placement.course, scope)} and ask for a learning plan there.`
      : redirectText(placement.course, scope, snapshot.moduleId)
    yield { type: 'text', author: 'teacher', delta: text }
    await speakRedirect(studentId, placement, store, text)
    teacherReplied = true
  }
  // A downgrade whose move is not a redirect (the hint ladder lowering a rung)
  // is still spoken by the Teacher, as the ruled move. Its words are buffered and
  // released only once the VerifyShield has ruled the whole Response package.
  else if ((teacherVerdict?.decision === 'allow' || teacherVerdict?.decision === 'downgrade')
    && teacherVerdict.move && teacherVerdict.move.type !== 'request_plan') {
    const retrieval = await researchForTurn(agents, context, placement, teacherVerdict.move, studentMessage, options)
    if (retrieval) {
      retrieved = retrieval.passages.length > 0 && (!retrieval.adaptive || retrieval.adaptive.stopReason === 'sufficient')
      context.passages = retrieval.passages.map(({ id, documentTitle, section, page, text }) => ({ id, documentTitle, section, page, text }))
      if (retrieval.adaptive) context.research = {
        route: retrieval.adaptive.route, coverage: retrieval.adaptive.coverage,
        stopReason: retrieval.adaptive.stopReason, moduleContents: retrieval.moduleContents ?? [],
      }
    }
    yield { type: 'progress', stage: 'checking' }
    const text = await renderTeacherReply(agents, context, teacherVerdict.move)
    let reading: RetrievalRecord['suggestion'] = null
    let packagedVerdict: Verdict = teacherVerdict
    if (!text) {
      renderFailed = true
      await rememberTeacherCouldNotAnswer(studentId, placement, store)
    }
    else {
      // The reading suggestion is asked for before release and ruled in the same package.
      const suggestion = retrieval && !retrieval.searchFailed ? await readingSuggestionFor(agents, context, retrieval, text) : null
      const handed = retrieval?.passages.map(passage => passage.id) ?? []
      const ruled = ruleTeacherPackage({ reply: text, readingSuggestion: suggestion, gate: { ...gate, handed }, options })
      packagedVerdict = packageVerdict(teacherVerdict, ruled)
      recordedVerdict = packagedVerdict
      if (suggestion) {
        const check = ruled?.readingSuggestion
        reading = { passageId: suggestion.passageId, verdict: check?.decision ?? 'block', reasonCode: check?.reasonCode ?? 'PASSAGE_NOT_RETRIEVED' }
      }
      const passage = suggestion && retrieval?.passages.find(item => item.id === suggestion.passageId)
      const card = passage ? { passageId: passage.id, documentTitle: passage.documentTitle, section: passage.section, page: passage.page } : null
      // Just before release the server recomputes the State version and the sign, and scans the
      // activity since the turn began. If any moved, the check-in is dropped: nothing is
      // released and no message is appended. The caller records the outcome as stale.
      if (seen.supportSign && await checkInIsStale(studentId, placement, quizStore, context, seen.supportSign, activityBaseline, options)) {
        checkInStale = true
        if (seen.checkIn) seen.checkIn.stale = true
      }
      else {
        teacherReplied = yield* releaseTeacherReply({ studentId, placement, store, move: teacherVerdict.move, text, ruled, card })
        packageBlocked = !teacherReplied
      }
    }
    await recordTeacherDecision(teacherVerdicts.map(verdict => verdict === teacherVerdict ? packagedVerdict : verdict))
    // The retrieval is recorded even when the reply failed, with no suggestion.
    if (retrieval) await recordRetrieval(studentId, turnId, placement, standing, context.learning.learningPattern, retrieval, reading, context.learning.stateVersion, options)
  }

  await recordTeacherRun(options, {
    turnId, studentId, courseId: placement.course.id, moduleId: placement.module.id, phase: 'turn',
    startedAt: new Date(teacherStarted).toISOString(), modelMs: Date.now() - teacherStarted,
    tokens: agents.teacher.takeUsage?.() ?? { input: null, output: null },
    outcome: teacherSettled.status === 'rejected' || renderFailed
      ? 'failed'
      : packageBlocked ? 'blocked' : tools.ended === 'step_cap' ? 'step_cap' : teacherReplied || planRequested ? 'ok' : 'quiet',
    verdict: packageBlocked ? 'block' : teacherVerdict?.decision ?? null,
  })
  if (!context.plan && !checkInStale && (planRequested || snapshot.failedTest || snapshot.wrongQuizAnswer || retrieved)) {
    const plan = await ensurePlan(studentId, placement, standing, store, quizStore, agents, options, { context, seen })
    if (planRequested) {
      const text = plan && !plan.allStepsRetired ? 'I added a learning plan to the Learn panel.' : planFallback
      yield { type: 'text', author: 'teacher', delta: text }
      await store.appendMessage(studentId, placement.module.id, {
        author: 'teacher', approvedMove: 'request_plan', text, exerciseId: placement.exercise.id,
      })
    }
  }
  const trace = verifyShieldTrace(teacherMove, recordedVerdict, snapshot)
  const state = await redrawWithTrace(studentId, placement, standing, store, quizStore, null, trace, options, context.learning.learningPattern)
  await scheduleChatAnalysis(studentId, placement, standing, seen, context, turnId, options)
  yield { type: 'state', state }
}

// Writes the revision a ruled revise_plan asks for, as a new row that keeps what
// the student agreed to. It says what brought it about and which turn's decision
// ruled on it. Nothing is written for a module with no plan.
async function reviseTurnPlan(
  studentId: string,
  placement: Placement,
  quizStore: QuizAnswerStore,
  context: TeacherContext,
  steps: readonly PlanStep[],
  turnId: string,
  options?: TurnOptions,
): Promise<void> {
  const plans = options?.plans
  const current = await plans?.latest(studentId, placement.module.id)
  if (!plans || !current) return
  const candidate: LearningPlan = {
    ...current,
    revision: current.revision + 1,
    steps: withReadings(steps, context.researchFindings),
    createdAt: (options?.now?.() ?? new Date()).toISOString(),
  }
  const records = await planRecordsFor(studentId, placement, quizStore, options, context.learning.learningPattern)
  await plans.append(studentId, {
    moduleId: candidate.moduleId,
    revision: candidate.revision,
    steps: candidate.steps,
    currentStep: planProgress(candidate, records, placement.course.failuresBeforeRevision).currentStep,
    agreedAt: current.agreedAt,
    trigger: context.plan?.triggers.join(',') || null,
    decisionTurnId: turnId,
  })
}

interface PlanState {
  plan: LearningPlan
  progress: PlanProgress
}

// The student's records of the module, as the plan reads them to tell what is done.
async function planRecordsFor(
  studentId: string,
  placement: Placement,
  quizStore: QuizAnswerStore,
  options?: TurnOptions,
  pattern?: LearningPattern,
): Promise<PlanRecords> {
  const moduleId = placement.module.id
  const exerciseIds = new Set(placement.module.exercises.map(exercise => exercise.id))
  const [quizRows, submissions, activity, learned] = await Promise.all([
    quizStore.forStudentModule(studentId, moduleId),
    options?.submissions?.forStudent(studentId) ?? [],
    options?.activity?.forStudent(studentId) ?? [],
    pattern ?? learningPatternFor(studentId, placement, options),
  ])
  return {
    // A right retry answers the question for the plan, as a right first answer does.
    quizAnswers: quizRows.flatMap(row => [
      { questionId: row.questionId, correct: row.correct, time: row.time },
      ...(row.retry?.correct ? [{ questionId: row.questionId, correct: true, time: row.retry.time }] : []),
    ]),
    submissions: submissions
      .filter(row => row.moduleId === moduleId)
      .map(row => ({ exerciseId: row.exerciseId, outcome: row.outcome, time: row.createdAt })),
    activity: activity
      .filter(event => event.moduleId === moduleId || (typeof event.payload.exerciseId === 'string' && exerciseIds.has(event.payload.exerciseId)))
      .map(event => ({ type: event.type, time: event.time, payload: event.payload })),
    materialsSeconds: learned.materialsSeconds.find(item => item.moduleId === moduleId)?.seconds ?? 0,
    weakSpot: weakSpotFor(learned, moduleId),
  }
}

// The plan in force for the module and how far the student's records say it has got.
async function planStateFor(
  studentId: string,
  placement: Placement,
  quizStore: QuizAnswerStore,
  options?: TurnOptions,
  pattern?: LearningPattern,
  known?: LearningPlan | null,
): Promise<PlanState | null> {
  const plan = known === undefined ? await options?.plans?.latest(studentId, placement.module.id) : known
  // A plan whose steps were all retired (ADR 0015) is not in force.
  if (!plan || plan.allStepsRetired) return null
  const records = await planRecordsFor(studentId, placement, quizStore, options, pattern)
  return { plan, progress: planProgress(plan, records, placement.course.failuresBeforeRevision) }
}

// The plan as the student sees it, with its steps marked done from their records.
async function presentedPlan(
  studentId: string,
  placement: Placement,
  quizStore: QuizAnswerStore,
  plan: LearningPlan | null | undefined,
  options?: TurnOptions,
  pattern?: LearningPattern,
): Promise<LearningPlanView | null> {
  const state = await planStateFor(studentId, placement, quizStore, options, pattern, plan)
  return state ? planView(state.plan, placement.module, state.progress) : null
}

async function redrawWithTrace(
  studentId: string,
  placement: Placement,
  standing: CourseStanding,
  store: ConversationStore,
  quizStore: QuizAnswerStore,
  mode: 'learn' | null,
  trace: TurnTrace,
  options?: TurnOptions,
  pattern?: LearningPattern,
): Promise<TurnState> {
  return {
    ...await redraw(studentId, placement, standing, store, quizStore, mode, options, pattern),
    trace,
  }
}

function settleCall<T>(work: Promise<T>): Promise<PromiseSettledResult<T>> {
  return work.then(
    value => ({ status: 'fulfilled', value }),
    (reason: unknown) => ({ status: 'rejected', reason }),
  )
}

function ruledPairs(
  proposals: readonly Proposal[],
  verdicts: readonly Verdict[],
): { proposal: Proposal, verdict: Verdict }[] {
  return verdicts.flatMap((verdict) => {
    const proposed = proposals.find(item => item.agent === verdict.agent)
    return proposed ? [{ proposal: proposed, verdict }] : []
  })
}

interface DecisionsToRecord {
  stateVersion?: string
  studentId: string
  ruled: readonly { proposal: Proposal, verdict: Verdict }[]
  snapshot: TurnSnapshot
  masteryThreshold: number
  decisions: DecisionLogStore | undefined
  // The Teacher's tools for this turn: their calls go on the Teacher's decisions, and a Teacher whose
  // tool loop ended at the step cap is recorded even though it proposed nothing.
  teacherTools?: TurnTools
  // Shared by the original proposal and any replacement in the opening turn.
  turnId?: string
  codeVersion?: string
  courseHistoryId?: number | null
  // The turn's module, and the pattern snapshot kept on each decision for audit.
  moduleId: string
  learningPattern: LearningPattern
  // The findings behind a plan the Teacher proposed or revised this turn.
  research?: ResearchFindings
}

async function recordDecisions({
  stateVersion,
  studentId,
  ruled,
  snapshot,
  masteryThreshold,
  decisions,
  teacherTools,
  turnId = crypto.randomUUID(),
  codeVersion,
  courseHistoryId,
  moduleId,
  learningPattern,
  research,
}: DecisionsToRecord): Promise<void> {
  if (!decisions) return
  const time = new Date().toISOString()
  // What every decision of the turn shares; each outcome adds only how it ended.
  const decision = (agent: TurnAgent, ending: DecisionEnding, research?: ResearchFindings): DecisionRecord => ({
    time,
    studentId,
    turnId,
    agent,
    ...ending,
    masteries: snapshot.masteries.map(item => ({ ...item })),
    unlockedModuleIds: [...snapshot.unlockedModuleIds],
    verifyShieldOn: snapshot.verifyShieldOn,
    masteryThreshold,
    ...(agent === 'teacher' && teacherTools ? { toolTrace: teacherTools.trace.map(call => ({ ...call })) } : {}),
    ...(research && research.findings.length > 0 ? { research } : {}),
    ...(codeVersion === undefined && courseHistoryId === undefined
      ? {}
      : { codeVersion: codeVersion ?? null, courseHistoryId: courseHistoryId ?? null }),
    moduleId,
    learningPattern,
    ...(agent === 'teacher' && stateVersion ? { stateVersion } : {}),
  })
  if (teacherTools?.ended === 'step_cap') {
    // Not a ruling: the Teacher never reached a move, so the VerifyShield had nothing to rule on.
    await decisions.append(decision('teacher', {
      outcome: 'step_cap',
      proposedMove: 'none',
      proposedScope: null,
      verdict: null,
      ruledMove: null,
      ruledScope: null,
      ruleId: null,
      reasonCode: null,
    }))
  }
  for (const { proposal, verdict } of ruled) {
    // A plan or revision carries the findings it was built beside; no other decision does.
    const planMove = proposal.move.type === 'propose_plan' || proposal.move.type === 'revise_plan'
    await decisions.append(decision(verdict.agent, {
      outcome: 'ruled',
      proposedMove: moveKey(proposal.move),
      proposedScope: proposedScope(proposal.move),
      verdict: verdict.decision,
      ruledMove: verdict.move ? moveKey(verdict.move) : null,
      ruledScope: verdict.move ? proposedScope(verdict.move) : null,
      ruleId: verdict.ruleId,
      reasonCode: verdict.reasonCode,
      ruleChecks: verdict.ruleChecks.map(check => ({ ...check })),
    }, planMove ? research : undefined))
  }
}

// The unresolved mistakes the learning pattern holds for this module, as the
// Co-learner's prompt reads them.
function weakSpotCountFor(context: Pick<TeacherContext, 'moduleId' | 'learning'>): number | null {
  return context.learning.learningPattern.weakSpots.find(spot => spot.moduleId === context.moduleId)?.count ?? null
}

// The VerifyShield's check on one Co-learner analysis, as a decision of its own: the proposal is the
// analysis, and the rule checks are the analysis check's. It calls no tools, and the check runs
// whether or not the move check is switched on, which the decision records as it stood.
function coLearnerDecisionRecorder(
  studentId: string,
  turnId: string,
  placement: Placement,
  standing: CourseStanding,
  learningPattern: LearningPattern,
  options?: TurnOptions,
): ((verdict: MistakeAnalysisVerdict) => Promise<void>) | undefined {
  const decisions = options?.decisions
  if (!decisions) return undefined
  return async (verdict) => {
    const deciding = verdict.checks.at(-1)
    await decisions.append({
      ...turnFields('co_learner', studentId, turnId, placement, standing, learningPattern, options),
      outcome: 'ruled',
      proposedMove: coLearnerProposal,
      verdict: verdict.decision,
      ruledMove: verdict.decision === 'block' ? null : coLearnerProposal,
      ruledScope: verdict.decision === 'block' ? null : placement.module.id,
      ruleId: deciding?.ruleId ?? 'analysis_evidence',
      reasonCode: deciding?.reasonCode ?? 'evidence_mismatch',
      ruleChecks: verdict.checks.map(check => ({ ...check })),
    })
  }
}

// The part of a decision that is the same whether it ruled on an analysis, wrote
// the Planning brief, or recorded the Teacher's research.
function turnFields(
  agent: 'teacher' | 'co_learner',
  studentId: string,
  turnId: string,
  placement: Placement,
  standing: CourseStanding,
  learningPattern: LearningPattern,
  options?: TurnOptions,
) {
  return {
    time: new Date().toISOString(),
    studentId,
    turnId,
    agent,
    proposedScope: placement.module.id,
    toolTrace: [],
    masteries: standing.masteries.map(item => ({ ...item })),
    unlockedModuleIds: [...standing.unlockedModuleIds],
    verifyShieldOn: options?.verifyShieldOn !== false,
    masteryThreshold: placement.course.masteryThreshold,
    ...(options?.codeVersion === undefined && options?.courseHistoryId === undefined
      ? {}
      : { codeVersion: options?.codeVersion ?? null, courseHistoryId: options?.courseHistoryId ?? null }),
    moduleId: placement.module.id,
    learningPattern,
  }
}

// A Teacher run that cannot be stored is lost from the log, not from the turn.
async function recordTeacherRun(options: TurnOptions | undefined, run: TeacherRun): Promise<void> {
  if (!options?.teacherRuns) return
  try {
    await options.teacherRuns.record(run)
  }
  catch {
    console.error('Could not store the Teacher run.')
  }
}

// The Teacher researches only for an answer or an explanation about the
// module the student is on, which is unlocked. A locked-module or out-of-course
// question has been redirected before this, and a greeting, a progress question
// or an idle check-in is answered directly.
// A turn's research: what it read, and whether the search failed part way. A
// failed search hands nothing on.
type TurnResearch = ResearchResult & { searchFailed?: true }

async function researchForTurn(agents: Agents, context: TeacherContext, placement: Placement, move: Move, studentMessage: string, options?: TurnOptions): Promise<TurnResearch | null> {
  const search = options?.passageSearch
  if (!search || !studentMessage.trim()) return null
  if (researchDecision(move, placement.module.id, studentMessage) !== 'standard') return null
  const config = { ...defaultResearchConfig, ...options?.retrieval }
  const moduleIds = context.roadmap.filter(module => module.state !== 'closed').map(module => module.id)
  const adaptive: AdaptiveResearchOptions | undefined = options?.agenticResearch ? {
    moduleIds,
    modules: placement.course.studyModules.filter(module => moduleIds.includes(module.id)).map(module => ({
      id: module.id, title: nameOfModule(placement.course, module.id), text: materialsText(module.materials),
    })),
    learning: context.learning.learningPattern.weakSpots.map(spot => ({ moduleId: spot.moduleId, unresolved: spot.count })),
    assess: agents.assessResearch ?? (async () => null),
    limits: options.agenticResearch.limits,
  } : undefined
  try {
    const result = await researchOperation(
      { courseId: placement.course.id, moduleName: nameOfModule(placement.course, placement.module.id) },
      studentMessage,
      context.conversation,
      search,
      config,
      agents.rewriteQuery,
      adaptive,
    )
    return result.adaptive?.failureStage === 'search' ? { ...result, passages: [], moduleContents: [], searchFailed: true } : result
  }
  catch (cause) {
    // A search that fails leaves the Teacher answering as before, from no
    // passages, and is recorded as search_failed, never as a retrieval.
    if (!(cause instanceof ResearchSearchFailed)) {
      console.error(`Research failed: ${cause instanceof Error ? cause.message : String(cause)}`)
      return null
    }
    console.error(cause.message)
    return { classification: 'needs_reading', rounds: cause.rounds, passages: [], searchFailed: true }
  }
}

// The Teacher's reading suggestion for a reply from passages, part of its Response package.
// The VerifyShield rules it with the reply.
async function readingSuggestionFor(agents: Agents, context: TeacherContext, retrieval: ResearchResult, reply: string): Promise<{ passageId: string } | null> {
  if (retrieval.adaptive && retrieval.adaptive.stopReason !== 'sufficient') return null
  if (!retrieval.passages.length || !agents.teacher.suggestReading) return null
  try {
    const suggestion = await agents.teacher.suggestReading(context, reply)
    return suggestion ? { passageId: suggestion.passageId } : null
  }
  catch (cause) {
    logModelFailure('teacher reading suggestion', cause)
    return null
  }
}

// Every retrieval is the Teacher's decision. It writes no evidence and changes no mastery.
async function recordRetrieval(
  studentId: string,
  turnId: string,
  placement: Placement,
  standing: CourseStanding,
  learningPattern: LearningPattern,
  retrieval: TurnResearch,
  suggestion: RetrievalRecord['suggestion'],
  stateVersion: string | undefined,
  options?: TurnOptions,
): Promise<void> {
  const decisions = options?.decisions
  if (!decisions) return
  const record: RetrievalRecord = {
    ...(retrieval.adaptive ? { adaptive: retrieval.adaptive } : {}),
    classification: retrieval.classification,
    rounds: retrieval.rounds.map(round => ({ query: round.query, passages: round.passages.map(passage => ({ ...passage })) })),
    handed: retrieval.passages.map(passage => passage.id),
    suggestion,
  }
  if (retrieval.searchFailed) {
    // Not a ruling: there was nothing to rule on.
    await decisions.append({
      ...turnFields('teacher', studentId, turnId, placement, standing, learningPattern, options),
      ...(stateVersion ? { stateVersion } : {}),
      outcome: 'search_failed',
      proposedMove: retrievalProposal,
      verdict: null,
      ruledMove: null,
      ruledScope: null,
      ruleId: null,
      reasonCode: 'SEARCH_FAILED',
      retrieval: { ...record, handed: [], suggestion: null },
    })
    return
  }
  const blocked = suggestion?.verdict === 'block'
  const reasonCode = suggestion?.reasonCode ?? (retrieval.passages.length ? 'NO_SUGGESTION' : 'NO_PASSAGE_ABOVE_THRESHOLD')
  await decisions.append({
    ...turnFields('teacher', studentId, turnId, placement, standing, learningPattern, options),
    ...(stateVersion ? { stateVersion } : {}),
    outcome: 'ruled',
    proposedMove: retrievalProposal,
    verdict: blocked ? 'block' : 'allow',
    ruledMove: blocked ? null : retrievalProposal,
    ruledScope: blocked ? null : placement.module.id,
    ruleId: readingSuggestionRuleId,
    reasonCode,
    ruleChecks: [{ ruleId: readingSuggestionRuleId, passed: !blocked, reasonCode }],
    retrieval: record,
  })
}

const retrievalProposal = 'retrieve_passages'

// What a Co-learner decision names as its proposal.
const coLearnerProposal = 'mistake_analysis'

// The part of a decision that says how it ended.
type DecisionEnding = Pick<DecisionRecord, 'outcome' | 'proposedMove' | 'proposedScope' | 'verdict' | 'ruledMove' | 'ruledScope' | 'ruleId' | 'reasonCode' | 'ruleChecks'>

// The Teacher's tools for one turn, bound to this student's standing in this course: the model
// chooses only whether to call them, never whose mastery they read. The standing's masteries are
// the stored ones, read (and, for a module with no row yet, computed and saved) when the turn began.
function teacherTools(studentId: string, placement: Placement, standing: CourseStanding, options?: TurnOptions): TurnTools {
  const scope = { studentId, courseId: placement.course.id, moduleId: placement.module.id, exercise: placement.exercise }
  const input = { studentId, course: placement.course, standing }
  const read = options?.coLearner?.readMastery ?? readMastery
  return createAgentTools({
    masteryThreshold: placement.course.masteryThreshold,
    async readMastery() {
      return (await read(scope, input)).modules
    },
  })
}

function verifyShieldTrace(
  teacherMove: Move | null,
  verdict: Verdict | undefined,
  snapshot: TurnSnapshot,
): TurnTrace {
  return {
    active: false,
    verifyShieldOn: snapshot.verifyShieldOn,
    masteries: snapshot.masteries.map(item => ({ ...item })),
    unlockedModuleIds: [...snapshot.unlockedModuleIds],
    agents: [{
      agent: 'teacher',
      proposal: teacherMove ? moveKey(teacherMove) : null,
      scope: teacherMove ? proposedScope(teacherMove) : null,
      verdict: verdict ? {
        decision: verdict.decision,
        ruleId: verdict.ruleId,
        reasonCode: verdict.reasonCode,
      } : null,
    }],
  }
}

function proposedScope(move: Move): string | null {
  return 'scope' in move ? move.scope : null
}

async function teacherContext(
  studentId: string,
  placement: Placement,
  standing: CourseStanding,
  store: ConversationStore,
  quizStore: QuizAnswerStore,
  seen: SeenWork,
  options?: TurnOptions,
): Promise<TeacherContext> {
  const [messages, learning] = await Promise.all([
    store.messages(studentId, placement.module.id),
    learningContext(
      { studentId, courseId: placement.course.id, moduleId: placement.module.id, exercise: placement.exercise },
      {
        course: placement.course,
        courseHistoryId: options?.courseHistoryId,
        sources: { ...options, quizAnswers: quizStore },
        excludeMessageId: seen.chatAnalysis?.message.id,
        excludeQuizQuestionId: seen.quizAnswer?.questionId,
      },
    ),
  ])
  return {
    learning,
    quizAnswer: quizAnswerFor(placement.module, seen.quizAnswer),
    moduleId: placement.module.id,
    exercises: placement.module.exercises.map(exercise => ({ id: exercise.id, title: exercise.title })),
    quiz: placement.module.quiz.map(question => ({ id: question.id, prompt: question.prompt })),
    materials: placement.module.materials.map(block => ({ ...block })),
    ...(placement.course.extraMaterials?.length ? { extraMaterials: placement.course.extraMaterials.map(item => item.title) } : {}),
    hintLadder: [...placement.module.hintLadder],
    exercise: {
      id: placement.exercise.id,
      title: placement.exercise.title,
      statement: placement.exercise.statement,
      starterCode: placement.exercise.starterCode,
      tests: placement.exercise.tests.map(test => ({ ...test })),
    },
    draft: seen.draft,
    runOutput: seen.runOutput,
    submission: copySubmission(seen.submission),
    conversation: messages.map(message => ({
      author: message.author,
      text: textWithQuote(message),
      approvedMove: message.approvedMove,
    })),
    // Mastery stays out: the Teacher looks it up with get_student_mastery.
    roadmap: roadmapForStanding(placement.course, standing).map(({ mastery: _mastery, ...module }) => module),
    plan: planContext(placement.module, await planStateFor(studentId, placement, quizStore, options, learning.learningPattern)),
    // Told even after the student has dismissed the dialog, for as long as the rules choose it.
    studySuggestion: await studyStepFor(studentId, placement, standing, options)
      .then(step => step ? { sentence: step.sentence, moduleId: step.moduleId } : null),
    passages: [],
    researchFindings: { findings: [] },
    ...(seen.supportSign ? { supportSign: { ...seen.supportSign } } : {}),
  }
}

// What the Teacher is told of the plan in force: its steps in the student's
// words with what is done and where they are, and what happened since the last
// revision.
function planContext(module: StudyModule, state: PlanState | null): TeacherContext['plan'] {
  if (!state) return null
  return {
    revision: state.plan.revision,
    agreed: state.plan.agreedAt !== null,
    steps: state.plan.steps.map((step, index) => ({
      kind: step.kind,
      ref: step.ref,
      title: planStepTitle(step, module),
      done: state.progress.done[index] ?? false,
      current: index === state.progress.currentStep,
      ...(step.reading?.documentTitle && step.reading.section !== undefined
        ? { reading: { passageId: step.reading.passageId, documentTitle: step.reading.documentTitle, section: step.reading.section, page: step.reading.page ?? null } }
        : {}),
    })),
    triggers: [...state.progress.triggers],
    approachAwaitingTry: state.progress.approachAwaitingTry,
  }
}

// This turn's Quiz answer in the Teacher's answered-quiz shape, or null on any other event. An
// unanswered question yields nothing, so its correct choice never leaves the server.
function quizAnswerFor(
  module: StudyModule,
  current: SeenWork['quizAnswer'],
): (AnsweredQuizResult & { questionId: string }) | null {
  if (!current) return null
  const question = module.quiz.find(item => item.id === current.questionId)
  if (!question) return null
  return {
    questionId: question.id,
    prompt: question.prompt,
    choice: current.choice,
    chosenAnswer: question.choices[current.choice],
    correctIndex: question.correctIndex,
    correct: current.correct,
    explanation: question.explanation,
    feedback: question.choiceFeedback?.[current.choice as 0 | 1 | 2 | 3] ?? null,
  }
}

function textWithQuote(message: StoredMessage): string {
  return message.quote ? `${message.quote.text}\n${message.text}` : message.text
}

async function rememberTeacherCouldNotAnswer(
  studentId: string,
  placement: Placement,
  store: ConversationStore,
): Promise<void> {
  await store.appendMessage(studentId, placement.module.id, {
    author: 'teacher',
    approvedMove: null,
    text: teacherFallback,
    exerciseId: placement.exercise.id,
  })
}

async function viewPlacement(
  course: Course,
  studentId: string,
  store: ConversationStore,
  estimate: CourseEstimate,
  knownPoint: ResumePoint | null,
): Promise<{ placement: Placement, point: ResumePoint | null }> {
  // With no resume point the student starts on the furthest module their
  // evidence has unlocked, which is Module 1 when they have no evidence.
  const opening = studyModule(course, furthestUnlockedModuleId(course, estimate))
  if (!opening) throw new Error('The first module of the course is missing.')
  let point = knownPoint
  const moduleId = point ? canonicalModuleId(point.moduleId) : opening.id
  const module = studyModule(course, moduleId)
  if (module && estimate.unlockedModuleIds.includes(module.id)) {
    const exercise = module.exercises.find(item => item.id === point?.exerciseId) ?? module.exercises[0]
    if (!point || point.moduleId !== module.id || point.exerciseId !== exercise.id) {
      point = { moduleId: module.id, exerciseId: exercise.id }
      await store.saveResumePoint(studentId, point)
    }
    return { placement: { course, module, exercise }, point }
  }

  const exercise = opening.exercises[0]
  if (!point) {
    point = { moduleId: opening.id, exerciseId: exercise.id }
    await store.saveResumePoint(studentId, point)
  }
  return { placement: { course, module: opening, exercise }, point }
}

async function adoptPlacement(
  studentId: string,
  store: ConversationStore,
  placement: Placement,
): Promise<void> {
  await store.saveResumePoint(studentId, {
    moduleId: placement.module.id,
    exerciseId: placement.exercise.id,
  })
}

async function redraw(
  studentId: string,
  placement: Placement,
  standing: CourseStanding,
  store: ConversationStore,
  quizStore: QuizAnswerStore,
  mode: 'learn' | null = null,
  options?: TurnOptions,
  // The pattern the Teacher saw this turn, when a caller already computed it;
  // redraw reads the records itself otherwise.
  pattern?: LearningPattern,
): Promise<TurnState> {
  const seen = pattern ?? await learningPatternFor(studentId, placement, options)
  const [messages, displayName, quizAnswers, learningPlan, suggestion] = await Promise.all([
    store.messages(studentId, placement.module.id),
    store.displayName(studentId),
    quizStore.forStudentModule(studentId, placement.module.id),
    presentedPlan(studentId, placement, quizStore, undefined, options, seen),
    studySuggestionFor(studentId, placement, standing, options),
  ])
  return composeState(placement, standing, messages, displayName, mode, quizAnswers, seen, learningPlan, suggestion)
}

// The one step the fixed rules choose from the student's activity log for this course, or null
// when no situation is true. Nothing is written: the log is not evidence.
async function studyStepFor(
  studentId: string,
  placement: Placement,
  standing: CourseStanding,
  options?: TurnOptions,
): Promise<StudyStep | null> {
  if (!options?.activity) return null
  return chooseStudyStep({
    course: placement.course,
    rows: await options.activity.forStudent(studentId),
    currentModuleId: placement.module.id,
    currentExerciseId: placement.exercise.id,
    unlockedModuleIds: standing.unlockedModuleIds,
  })
}

// The step as the dialog shows it: null once this episode of it was dismissed.
async function studySuggestionFor(
  studentId: string,
  placement: Placement,
  standing: CourseStanding,
  options?: TurnOptions,
): Promise<StudySuggestionView | null> {
  const step = await studyStepFor(studentId, placement, standing, options)
  if (!step) return null
  const dismissed = await options?.studySuggestions?.dismissed(studentId) ?? { anchors: new Map(), lastAt: null }
  return visibleStudySuggestion(step, dismissed, options?.now?.() ?? new Date())
}

// The pattern's weak spots in plain words: for each module, how many mistakes
// are still open and the exercise or quiz question each sits on, named from the
// course, so the student is told what to work on without any ids.
function weakSpotTexts(cards: readonly WeakSpotCard[]): string[] {
  return cards.map(card => `In ${card.moduleName}: ${card.count} mistakes still open, on ${joinList(card.targets)}.`)
}

function weakSpotCardsFor(pattern: LearningPattern, placement: Placement): WeakSpotCard[] {
  return pattern.weakSpots.map(spot => ({
    moduleId: spot.moduleId,
    moduleName: nameOfModule(placement.course, spot.moduleId),
    count: spot.count,
    targets: spot.targets.map(target => targetText(placement.course, spot.moduleId, target)),
  }))
}

function targetText(course: Course, moduleId: string, target: MistakeTarget): string {
  const module = course.studyModules.find(item => item.id === moduleId)
  if (target.kind === 'exercise') {
    const exercise = module?.exercises.find(item => item.id === target.id)
    return exercise ? `the exercise "${exercise.title}"` : `the exercise ${target.id}`
  }
  const question = module?.quiz.find(item => item.id === target.id)
  return question ? `the quiz question "${question.prompt}"` : `the quiz question ${target.id}`
}

function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

// The learning pattern for one student in the turn's course: a pure read of the
// student's records through the stores, nothing written. A store that is absent
// contributes nothing.
function learningPatternFor(
  studentId: string,
  placement: Placement,
  options?: TurnOptions,
  checkedChat?: Promise<CheckedChatAnalysis[]>,
): Promise<LearningPattern> {
  return gatherLearningPattern(options ?? {}, studentId, placement.course, checkedChat)
}

// The exercises the student has passed, with the verified attempts each took:
// the learning pattern's counts, named from the course, in course order. Mastery
// is the roadmap's; no review signal and no raw activity event reaches here.
function presentedProgress(course: Course, pattern: LearningPattern): ProgressView {
  const attempts = new Map(pattern.exerciseAttempts.filter(item => item.passed).map(item => [item.exerciseId, item.attempts]))
  return {
    completedExercises: course.studyModules.flatMap(module =>
      module.exercises.flatMap((exercise) => {
        const taken = attempts.get(exercise.id)
        return taken === undefined
          ? []
          : [{ moduleId: module.id, moduleName: nameOfModule(course, module.id), exerciseId: exercise.id, title: exercise.title, attempts: taken }]
      })),
  }
}

function composeState(
  placement: Placement,
  standing: CourseStanding,
  messages: readonly StoredMessage[],
  displayName: string,
  mode: 'learn' | null,
  quizAnswers: readonly QuizAnswerRow[],
  pattern: LearningPattern,
  learningPlan: LearningPlanView | null = null,
  studySuggestion: StudySuggestionView | null = null,
): TurnState {
  const weakSpotCards = weakSpotCardsFor(pattern, placement)
  return {
    displayName,
    course: placement.course.title,
    courseDescription: placement.course.description,
    courseExtraMaterials: placement.course.extraMaterials,
    courseRoadmap: presentedRoadmap(placement.course, standing),
    masteryThreshold: placement.course.masteryThreshold,
    weakSpots: weakSpotTexts(weakSpotCards),
    weakSpotCards,
    progress: presentedProgress(placement.course, pattern),
    learningPlan,
    studySuggestion,
    workingArea: {
      mode,
      moduleId: placement.module.id,
      moduleName: nameOfModule(placement.course, placement.module.id),
      materials: placement.module.materials.map(block => ({ ...block })),
      exercise: presentExercise(placement.exercise),
      exercises: placement.module.exercises.map(choice => ({
        id: choice.id,
        title: choice.title,
      })),
      quiz: presentQuiz(placement.module, quizAnswers),
    },
    conversation: messages.map(message => presentMessage(message, displayName)),
  }
}

function presentQuiz(
  module: StudyModule,
  quizAnswers: readonly QuizAnswerRow[],
): QuizQuestionView[] {
  return module.quiz.map((question) => {
    const answered = quizAnswers.find(row => row.questionId === question.id)
    // The latest choice: the latest retry of a wrong first answer, or the first answer.
    const choice = answered?.retry?.choice ?? answered?.choice
    const solved = Boolean(answered && (answered.correct || answered.retry?.correct))
    const feedback = !solved && choice !== undefined ? question.choiceFeedback?.[choice as 0 | 1 | 2 | 3] : undefined
    return {
      id: question.id,
      prompt: question.prompt,
      choices: question.choices,
      ...(answered && !solved ? { canPractise: true } : {}),
      // The correct choice and the explanation are attached only once the
      // student has chosen it, so a question they can still retry never
      // reveals them (ADR 0019).
      result: answered && choice !== undefined
        ? {
            choice,
            correctIndex: solved ? question.correctIndex : null,
            correct: solved,
            explanation: solved ? question.explanation : null,
            ...(feedback ? { feedback } : {}),
          }
        : null,
    }
  })
}

function presentMessage(message: StoredMessage, displayName: string): ConversationMessage {
  const speaker = message.author === 'event' && isSubmissionSummary(message.text)
    ? { name: 'Practice check', role: 'Result' }
    : message.author === 'event' && isQuizSummary(message.text)
      ? { name: 'Quiz', role: 'Result' }
      : {
          student: { name: displayName, role: 'Student' },
          teacher: { name: 'Teacher', role: 'Teacher' },
          event: { name: 'Exercise', role: 'Marker' },
        }[message.author]

  return {
    id: message.id,
    author: message.author,
    name: speaker.name,
    role: message.author === 'teacher' ? teacherMoveLabel(message.approvedMove) : speaker.role,
    text: message.text,
    exerciseId: message.exerciseId,
    approvedMove: message.approvedMove,
    openInLearn: message.author === 'teacher'
      && (message.approvedMove === 'explain_concept' || message.approvedMove === 'answer_question'),
    ...(message.createdAt ? { createdAt: message.createdAt } : {}),
    ...(message.quote ? { quote: message.quote } : {}),
    ...(message.readingSuggestion ? { readingSuggestion: message.readingSuggestion } : {}),
  }
}

function teacherMoveLabel(approvedMove: string | null): string {
  if (approvedMove === 'redirect_to_module') return 'Not yet'
  if (approvedMove === 'explain_concept') return 'Explanation'
  if (approvedMove === 'answer_question') return 'Answer'
  if (approvedMove?.startsWith('hint_level_')) return 'Hint'
  if (approvedMove === 'explain_mistake') return 'Mistake'
  if (approvedMove === 'reveal_answer') return 'Answer revealed'
  if (approvedMove?.startsWith('advance_to_module:')) return 'Next module'
  if (approvedMove === 'stay_and_practise') return 'Keep practising'
  if (approvedMove === 'revise_plan') return 'Plan revised'
  if (approvedMove === 'continue_plan') return 'Check-in'
  return ''
}

function presentExercise(exercise: Exercise): CurrentExercise {
  return {
    id: exercise.id,
    title: exercise.title,
    statement: exercise.statement,
    starterCode: exercise.starterCode,
    // Test feedback is the lecturer's, sent only in the course preview.
    tests: [
      { name: exercise.tests[0].name, expression: exercise.tests[0].expression, expected: exercise.tests[0].expected },
      { name: exercise.tests[1].name, expression: exercise.tests[1].expression, expected: exercise.tests[1].expected },
      { name: exercise.tests[2].name, expression: exercise.tests[2].expression, expected: exercise.tests[2].expected },
    ],
  }
}

interface SeenWork {
  // The Co-learner's Support sign, only on a check-in after a Quiet period.
  supportSign?: SupportSign
  // Set on a check-in only: the stale check flips it when the state moved before release, so
  // the caller records the outcome as stale.
  checkIn?: { stale: boolean }
  draft: string | null
  runOutput: RunOutput | null
  submission: SubmissionCheck | null
  submissionEvidenceRef?: string
  activityAnalysis?: ActivityAnalysis
  chatAnalysis?: ChatAnalysis
  // The quiz answer stored in this turn, null on any other event. Only the
  // answer just made can count as this turn's mistake.
  quizAnswer: { correct: boolean, questionId: string, choice: number } | null
}

// The student saw and did nothing on this turn: the fields an opening turn or a
// plan call hands the Teacher.
function noSeenWork(): SeenWork {
  return { draft: null, runOutput: null, submission: null, quizAnswer: null }
}

interface MessageEvent {
  event: 'message'
  text: string
  clientMessageId?: string
  moduleId?: string
  exerciseId?: string
  draft?: unknown
  run?: unknown
  quote?: unknown
}

function messageQuote(body: MessageEvent): Quote | null {
  const quote = body.quote
  if (typeof quote !== 'object' || quote === null) return null
  if (!('text' in quote) || typeof quote.text !== 'string' || quote.text.trim() === '') return null
  if (!('moduleId' in quote) || typeof quote.moduleId !== 'string' || quote.moduleId.trim() === '') return null
  if (!('source' in quote) || (quote.source !== 'agent' && quote.source !== 'materials')) return null
  return { text: quote.text.trim(), source: quote.source, moduleId: quote.moduleId.trim() }
}

function isIdle(input: unknown): input is { event: 'idle' } {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === 'idle'
}

function isDismissStudySuggestion(input: unknown): input is { event: 'dismiss_study_suggestion', key: string } {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === 'dismiss_study_suggestion'
    && 'key' in input
    && typeof input.key === 'string'
}

function isPlanStart(input: unknown): input is { event: 'plan_start', moduleId?: string } {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === 'plan_start'
    && (!('moduleId' in input) || typeof input.moduleId === 'string')
}

function copySubmission(submission: SubmissionCheck | null): SubmissionCheck | null {
  if (!submission) return null
  return {
    code: submission.code,
    results: submission.results.map(result => ({ ...result })),
  }
}

interface SubmissionEvent {
  event: 'submission'
  code: string
  results: PracticeTestResult[]
  attemptId?: string
  moduleId?: string
  exerciseId?: string
}

const uncheckedSandbox: Sandbox = {
  async check() {
    return { outcome: 'refused', message: couldNotCheck }
  },
}

// The exercise's own tests, never the counts the browser sent.
async function checkedSubmission(
  code: string,
  tests: readonly { name: string, expression: string, expected: string }[],
  sandbox: Sandbox | undefined,
): Promise<SandboxReport> {
  const report = await (sandbox ?? uncheckedSandbox).check({
    code,
    tests: tests.map(test => ({
      name: test.name,
      expression: test.expression,
      expected: test.expected,
    })),
  })
  if (report.outcome === 'checked' && report.results.length === 0) {
    return { outcome: 'refused', message: couldNotCheck }
  }
  return report
}

async function rememberSubmission(store: SubmissionStore | undefined, submission: NewSubmission): Promise<void> {
  await store?.record(submission)
}

function submissionSummary(results: readonly { passed: boolean }[]): string {
  const passed = results.filter(result => result.passed).length
  return `${passed}/${results.length} tests passed`
}

function isSubmissionSummary(text: string): boolean {
  return /^\d+\/\d+ tests passed$/.test(text)
}

function isQuizSummary(text: string): boolean {
  return /^Quiz \d+: chose [A-D], (right|wrong)$/.test(text)
}

function messageDraft(body: MessageEvent): string | null {
  return typeof body.draft === 'string' ? body.draft : null
}

function messageRun(body: MessageEvent): RunOutput | null {
  const run = body.run
  if (typeof run !== 'object' || run === null) return null
  if (!('stdout' in run) || !('stderr' in run) || !('error' in run)) return null
  if (typeof run.stdout !== 'string' || typeof run.stderr !== 'string') return null
  if (run.error === null) return { stdout: run.stdout, stderr: run.stderr, error: null }
  if (typeof run.error !== 'object' || run.error === null) return null
  if (!('message' in run.error) || !('line' in run.error)) return null
  if (typeof run.error.message !== 'string' || typeof run.error.line !== 'number') return null
  if (!Number.isInteger(run.error.line) || run.error.line < 1) return null
  return {
    stdout: run.stdout,
    stderr: run.stderr,
    error: { message: run.error.message, line: run.error.line },
  }
}

function isSubmission(input: unknown): input is SubmissionEvent {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === 'submission'
    && 'code' in input
    && typeof input.code === 'string'
    && 'results' in input
    && Array.isArray(input.results)
    && input.results.length > 0
    && input.results.every(isPracticeResult)
    && (!('attemptId' in input) || (isLearningEventId(input.attemptId)
      && 'moduleId' in input && typeof input.moduleId === 'string'
      && 'exerciseId' in input && typeof input.exerciseId === 'string'))
}

function isPracticeResult(input: unknown): input is PracticeTestResult {
  return typeof input === 'object'
    && input !== null
    && 'name' in input
    && typeof input.name === 'string'
    && input.name.length > 0
    && 'passed' in input
    && typeof input.passed === 'boolean'
    && 'expected' in input
    && typeof input.expected === 'string'
    && 'actual' in input
    && typeof input.actual === 'string'
}

function isMessage(input: unknown): input is MessageEvent {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === 'message'
    && 'text' in input
    && typeof input.text === 'string'
    && input.text.trim().length > 0
    && (!('clientMessageId' in input) || isLearningEventId(input.clientMessageId))
    && (!('moduleId' in input) || typeof input.moduleId === 'string')
    && (!('exerciseId' in input) || typeof input.exerciseId === 'string')
}

interface RunFinishedEvent {
  event: 'run_finished'
  moduleId: string
  exerciseId: string
  eventId: string
  outcome: FinishedRun['outcome']
  errorType?: unknown
  errorMessage?: unknown
}

function isRunFinished(input: unknown): input is RunFinishedEvent {
  return typeof input === 'object' && input !== null
    && 'event' in input && input.event === 'run_finished'
    && 'moduleId' in input && typeof input.moduleId === 'string'
    && 'exerciseId' in input && typeof input.exerciseId === 'string'
    && 'eventId' in input && isLearningEventId(input.eventId)
    && 'outcome' in input && isRunOutcome(input.outcome)
}

interface QuizAnswerEvent {
  event: 'quiz_answer'
  moduleId: string
  questionId: string
  choice: number
  firstAnswer?: true
  practiceEventId?: string
}

function isQuizAnswer(input: unknown): input is QuizAnswerEvent {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === 'quiz_answer'
    && 'moduleId' in input
    && typeof input.moduleId === 'string'
    && input.moduleId.length > 0
    && 'questionId' in input
    && typeof input.questionId === 'string'
    && input.questionId.length > 0
    && 'choice' in input
    && typeof input.choice === 'number'
    && (!('firstAnswer' in input) || (input.firstAnswer === true && !('practiceEventId' in input)))
    && (!('practiceEventId' in input) || isLearningEventId(input.practiceEventId))
}

function isLearningEventId(value: unknown): value is string {
  return typeof value === 'string' && /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value)
}

function isChoiceIndex(choice: number): boolean {
  return Number.isInteger(choice) && choice >= 0 && choice <= 3
}

function isOpenEvent(input: unknown): input is { event: 'open' } {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === 'open'
}

function isEditorSnapshotRequest(input: unknown): input is { event: 'editor_snapshot' } & Record<string, unknown> {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === 'editor_snapshot'
}

// A student who switched Teacher check-ins off is never spoken to unasked, unless the
// server flag is off. Without a profile store the default (on) holds; an unreadable profile
// counts as off, so a failed read never overrides a student's "off".
async function teacherCheckInsFor(options: TurnOptions | undefined, studentId: string): Promise<boolean> {
  if (options?.teacherCheckInsOn === false || !options?.profile) return true
  try {
    return (await options.profile.read(studentId)).teacherCheckIns !== false
  }
  catch {
    return false
  }
}

async function editorObservationFor(profile: ProfileStore | undefined, studentId: string): Promise<boolean> {
  if (!profile) return false
  try {
    return (await profile.read(studentId)).editorObservation === true
  }
  catch {
    return false
  }
}

// Editor snapshot ingestion is on unless the environment says off, so a rollback
// is a configuration change rather than a deploy.
// A runtime flag that is on unless set to off, false or 0.
export function flagOnUnlessOff(envValue: string | null | undefined): boolean {
  const value = (envValue ?? '').trim().toLowerCase()
  return value !== 'off' && value !== 'false' && value !== '0'
}

function isSelectModule(input: unknown): input is { event: 'select_module', moduleId: string } {
  return isModuleEvent(input, 'select_module')
}

function isPreviewModule(input: unknown): input is { event: 'preview_module', moduleId: string } {
  return isModuleEvent(input, 'preview_module')
}

function isModuleEvent<Event extends 'select_module' | 'preview_module' | 'plan_request'>(
  input: unknown,
  event: Event,
): input is { event: Event, moduleId: string } {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === event
    && 'moduleId' in input
    && typeof input.moduleId === 'string'
    && input.moduleId.length > 0
}

function isSelectExercise(input: unknown): input is { event: 'select_exercise', exerciseId: string } {
  return typeof input === 'object'
    && input !== null
    && 'event' in input
    && input.event === 'select_exercise'
    && 'exerciseId' in input
    && typeof input.exerciseId === 'string'
    && input.exerciseId.length > 0
}

function nameOfModule(course: Course, id: string): string {
  const named = course.modules.find(item => item.id === id)
  if (!named) throw new Error(`Study module ${id} is missing from the course module list.`)
  return named.name
}
