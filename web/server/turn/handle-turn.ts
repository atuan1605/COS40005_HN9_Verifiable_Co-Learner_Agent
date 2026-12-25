import { learningPattern } from '../learning-pattern'
import type { ActivityEvent } from '../activity-recorder'
import { submissionCheckForResult } from '../agents'
import { recordedSign, type ActivityAnalysis, type SupportSign } from '../co-learner'
import { canonicalModuleId, studyModule, type Course } from '../course'
import { couldNotCheck, type Sandbox, type SandboxReport } from '../sandbox'
import type { ConversationStore, ResumePoint } from '../storage/conversation-store'
import { dailyProposingTurnLimit } from '../storage/daily-turn-allowance'
import { furthestUnlockedModuleId, legacyUnlocksFor, readStoredMastery, saveMasteryFromEvidence, standingFor, storedCourseEstimate, type CourseEstimate, type Observation } from '../student-model'
import { studySuggestionKey } from '../study-suggestion'
import { teacherPausedReason } from '../../shared/interview'
import { interviewInProgress } from '../interview'
import { isRunErrorType, type QuizAnswerRequest, type RedrawState, type SubmissionRequest, type TurnEvent } from '../../shared/turn'
import { checkInIsStale, quietPeriodOpen, supportSignFor, teacherCheckInsFor } from './check-in'
import { analyseForReply, awaitPendingSubmission, scheduleAnalysisAfterNotice, scheduleChatAnalysis, scheduleSnapshotAnalysis } from './co-learner-analysis'
import { agreePlan, ensurePlan, prepareRevision, reviseTurnPlan } from './learning-plans'
import { chatWork, recordDiagnosticActivity } from './mistake-analysis'
import type { PlanStep } from '../learning-plan'
import { failedTest, canTeach, hanoiCalendarDay, noSeenWork, planStateFor, studentRecords, studyStepFor, teacherContext, teacherContextWithRecords, turnClock, wrongQuizAnswer, type Placement, type SeenWork, type StudentTurn, type TeachingTurn } from './student-turn'
import { teacherFind, teacherReply } from './teacher-reply'
import { recordPlanningBrief } from './turn-decisions'
import type { TurnEnvironment, TurnModel } from './turn-environment'
import { SignInRequiredError, UnknownExerciseError } from './turn-errors'
import { findQuestion, isChoiceIndex, isDismissStudySuggestion, isEditorSnapshotRequest, isIdle, isMessage, isModuleEvent, isOpenEvent, isPlanStart, isPreviewModule, isQuizAnswer, isRunFinished, isSelectExercise, isSelectModule, isSubmission, messageDraft, messageQuote, messageRun } from './turn-request'
import { composeState, presentedPlan, quizEventText, redrawn, studySuggestionFor, submissionSummary, type InnerEvent } from './turn-state'

const dailyTurnLimitNotice = `You have used your ${dailyProposingTurnLimit} turns for today. The Teacher will answer again tomorrow.`

const runReviewFallback = 'Start with the error shown for this Run. Check what the message points to before trying again.'

const quizReviewFallback = 'Read the question again and compare what your chosen answer does with what the question asks.'

const submissionReviewFallback = 'Start with the first failed check. Compare the expected result with what your code produced.'

const planFallback = 'The Teacher could not make a learning plan just now. Please try again.'

// What the finished state says about the turn besides the workspace itself.
interface TurnFlags {
  notice: string | null
  mistakePattern?: 'resolved'
}

export interface TurnRequest {
  sessionStudentId: string | null
  body: unknown
}

export function studentIdForTurn(request: TurnRequest): string {
  if (typeof request.sessionStudentId !== 'string' || request.sessionStudentId.length === 0) {
    throw new SignInRequiredError()
  }

  return request.sessionStudentId
}

// Runs one turn to its end and returns the state to show. `model` is left out for an event that
// never needs one; see `startTurn`.
export function handleTurn(request: TurnRequest, environment: TurnEnvironment, model?: TurnModel): Promise<RedrawState> {
  return finalState(streamTurn(request, environment, model))
}

async function finalState(events: AsyncGenerator<TurnEvent>): Promise<RedrawState> {
  let state: RedrawState | undefined
  for await (const event of events) {
    if (event.type === 'state') state = event.state
  }
  if (!state) throw new Error('The turn did not finish.')
  return state
}

export function streamTurn(request: TurnRequest, environment: TurnEnvironment, model?: TurnModel): AsyncGenerator<TurnEvent> {
  return withNotices(studentIdForTurn(request), request.body, environment, model ?? { agents: null, verifyShieldOn: true })
}

async function* withNotices(studentId: string, body: unknown, environment: TurnEnvironment, model: TurnModel): AsyncGenerator<TurnEvent> {
  const flags: TurnFlags = { notice: null }
  for await (const event of turnBody(studentId, body, environment, model, flags)) {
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
  environment: TurnEnvironment,
  model: TurnModel,
  flags: TurnFlags,
): AsyncGenerator<InnerEvent> {
  const { conversations, evidence: ledger } = environment
  // The ledger is read once a turn. A submission appends to it below and the
  // estimate is taken again, so the roadmap the student gets back already
  // counts the submission they just made.
  const [course, rows, knownPoint] = await Promise.all([
    environment.courses.course(environment.courseId),
    ledger.forStudent(studentId),
    conversations.resumePoint(studentId),
  ])
  let recordedUnlocks = await environment.unlocks.forStudent(studentId)
  const legacyUnlocks = legacyUnlocksFor(course, rows)
  // The estimate this turn reads. New evidence is stored before it is read again, so the
  // roadmap the student gets back already counts what they just did; otherwise the stored
  // copy is taken as it stands, and a module with no row yet is computed and saved first.
  async function refreshEstimate(evidence: readonly Observation[], newEvidence = false): Promise<CourseEstimate> {
    const stored = newEvidence
      ? await saveMasteryFromEvidence(course, evidence, studentId, environment.mastery)
      : await readStoredMastery(course, evidence, studentId, environment.mastery)
    const read = (unlockedSoFar: readonly string[]) => storedCourseEstimate(course, stored, unlockedSoFar)

    const estimate = read([...recordedUnlocks, ...legacyUnlocks])
    const newlyUnlocked = estimate.unlockedModuleIds.filter(id => !recordedUnlocks.includes(id))
    if (newlyUnlocked.length) {
      recordedUnlocks = await environment.unlocks.record(studentId, newlyUnlocked)
      return read(recordedUnlocks)
    }
    return estimate
  }
  const estimate = await refreshEstimate(rows)
  const { placement, point: openedPoint } = await viewPlacement(course, studentId, conversations, estimate, knownPoint)
  const turn: StudentTurn = { studentId, placement, standing: standingFor(estimate, placement.module.id), environment, model }
  async function countNewEvidence() {
    turn.standing = standingFor(await refreshEstimate(await ledger.forStudent(studentId), true), placement.module.id)
  }

  if (isEditorSnapshotRequest(body)) {
    await acceptSnapshot(turn, estimate, body)
    yield await redrawn(turn)
    return
  }

  if (isOpenEvent(body)) {
    const firstVisit = (await conversations.messages(studentId, placement.module.id)).length === 0
    if (firstVisit && canTeach(turn) && !(await interviewing(turn))) yield* introduceModule(turn, flags)
    else yield await redrawn(turn, { mode: firstVisit ? 'learn' : null })
    return
  }

  if (isModuleEvent(body, 'plan_request')) {
    if (body.moduleId === placement.module.id && canTeach(turn) && environment.plans) {
      const existing = await environment.plans.latest(studentId, placement.module.id)
      if (!existing || existing.allStepsRetired) {
        if (await proposingTurnAllowed(turn)) {
          const plan = await ensurePlan(turn)
          if (!plan || plan.allStepsRetired) flags.notice = planFallback
        }
        else flags.notice = dailyTurnLimitNotice
      }
    }
    yield await redrawn(turn)
    return
  }

  if (isDismissStudySuggestion(body)) {
    // Only the step the rules choose now can be dismissed, and only for the session student.
    const step = await studyStepFor(turn)
    if (step && studySuggestionKey(step) === body.key) {
      await environment.studySuggestions.dismiss(studentId, step.identity, step.anchor, turnClock(environment))
    }
    yield await redrawn(turn)
    return
  }

  if (isPlanStart(body)) {
    if (body.moduleId === undefined || body.moduleId === placement.module.id) await agreePlan(turn)
    yield await redrawn(turn)
    return
  }

  if (isSelectModule(body) || isPreviewModule(body)) {
    const preview = isPreviewModule(body)
    const chosen = studyModule(course, canonicalModuleId(body.moduleId))
    // Choosing a closed module changes nothing. A preview never writes the resume point.
    if (!chosen || !turn.standing.unlockedModuleIds.includes(chosen.id)) {
      yield await redrawn(turn)
      return
    }
    const sameModule = openedPoint !== null && canonicalModuleId(openedPoint.moduleId) === chosen.id
    const exercise = sameModule
      ? chosen.exercises.find(item => item.id === openedPoint.exerciseId) ?? chosen.exercises[0]
      : chosen.exercises[0]
    const next: StudentTurn = { ...turn, placement: { course, module: chosen, exercise }, standing: standingFor(estimate, chosen.id) }
    const [existing, displayName, quizAnswers, records, plan] = await Promise.all([
      conversations.messages(studentId, chosen.id),
      conversations.displayName(studentId),
      environment.quizAnswers.forStudentModule(studentId, chosen.id),
      studentRecords(next),
      environment.plans?.latest(studentId, chosen.id) ?? null,
      preview ? Promise.resolve() : adoptPlacement(next),
    ])
    // A preview of another module carries no suggestion: it records nothing and advises nothing.
    const suggestion = preview ? null : await studySuggestionFor(next, records.allActivity)
    const pattern = learningPattern(records)
    yield {
      type: 'state',
      state: composeState(next.placement, next.standing, existing, displayName, existing.length === 0 ? 'learn' : null, quizAnswers, pattern, await presentedPlan(next, { known: plan, pattern, records }), suggestion),
    }
    return
  }

  if (isSelectExercise(body)) {
    const exercise = placement.module.exercises.find(choice => choice.id === body.exerciseId)
    if (!exercise) throw new UnknownExerciseError()
    const next: StudentTurn = { ...turn, placement: { ...placement, exercise } }
    await adoptPlacement(next)
    await storeEvent(next, exercise.title)
    yield await redrawn(next)
    return
  }

  if (isRunFinished(body)) {
    if (body.moduleId === placement.module.id && body.exerciseId === placement.exercise.id) {
      const type = isRunErrorType(body.errorType) ? body.errorType : null
      const message = typeof body.errorMessage === 'string' && body.errorMessage.trim()
        ? body.errorMessage.trim().slice(0, 1024)
        : 'The editor could not complete this Run.'
      const { module, exercise } = placement
      const saved = await recordDiagnosticActivity(environment.activity, {
        studentId, courseId: course.id, type: 'run_finished',
        payload: { moduleId: module.id, exerciseId: exercise.id, eventId: body.eventId, outcome: body.outcome, errorType: body.outcome === 'error' ? type : null },
      })
      if (body.outcome === 'error' || body.outcome === 'failed') {
        if (saved === null) flags.notice = runReviewFallback
        if (saved === 'stored' && canTeach(turn)) {
          yield* replyToWork(turn, {
            ...noSeenWork(),
            runOutput: { stdout: '', stderr: '', error: { message, line: 0 } },
            activityAnalysis: {
              proof: { source: 'run', id: body.eventId, studentId, courseId: course.id, moduleId: module.id, exerciseId: exercise.id, outcome: body.outcome },
              error: { type, message },
            },
          }, flags)
          return
        }
      }
    }
    yield await redrawn(turn)
    return
  }

  if (isQuizAnswer(body)) {
    const analysisEnabled = Boolean(model.coLearner)
    if (body.practiceEventId) {
      const practice = await recordQuizPractice(turn, body, analysisEnabled)
      // A retry is in the ledger, so mastery is taken again.
      if (practice?.retried) await countNewEvidence()
      if (practice?.activityUnavailable) flags.notice = quizReviewFallback
      if (practice?.resolved) flags.mistakePattern = 'resolved'
      if (practice?.analysis && canTeach(turn)) {
        yield* replyToWork(turn, {
          ...noSeenWork(),
          quizAnswer: { correct: false, questionId: body.questionId, choice: body.choice },
          activityAnalysis: practice.analysis,
        }, flags)
        return
      }
      yield await redrawn(turn)
      return
    }
    const stepBefore = (await planStateFor(turn))?.progress.currentStep
    const marked = await recordQuizAnswer(turn, body)
    if (!marked) {
      yield await redrawn(turn)
      return
    }
    // Only a stored answer feeds the ledger (through the quiz store), so mastery
    // is taken again only then; an invalid or repeat answer leaves it untouched.
    if (marked.stored) await countNewEvidence()
    // A stored answer and a repeat that changes the question's answer both leave
    // an activity row: the ledger keeps the first answer only, so a repeat is the
    // only record that a wrong answer was put right, or a right one undone. A
    // repeat marks itself so the pattern never counts it beside the stored answer.
    const repeated = !marked.stored
    const previousCorrect = repeated && !body.firstAnswer
      ? await answeredBefore(turn, body.questionId, marked.previousCorrect)
      : marked.previousCorrect
    const changed = !repeated || (!body.firstAnswer && marked.correct !== previousCorrect)
    let diagnosis: ActivityAnalysis | undefined
    if (changed) {
      const eventId = analysisEnabled && !repeated && !marked.correct ? crypto.randomUUID() : undefined
      const saved = await recordQuizActivity(turn, body, marked.correct, repeated, eventId)
      if (saved === 'stored' && eventId) diagnosis = quizAnalysis(turn, body, eventId)
      if (saved === 'stored' && repeated && marked.correct && !previousCorrect) flags.mistakePattern = 'resolved'
    }
    // A wrong answer brings the agents in, as a failed submission does, and so does
    // a right answer that finishes a step of the plan; any other right answer, and
    // a repeat of an answered question, does not.
    const stepAfter = marked.stored ? (await planStateFor(turn))?.progress.currentStep : undefined
    const finishedStep = stepBefore !== undefined && stepAfter !== undefined && stepAfter > stepBefore
    if (marked.stored && (!marked.correct || finishedStep) && canTeach(turn)) {
      yield* replyToWork(turn, {
        ...noSeenWork(),
        quizAnswer: { correct: marked.correct, questionId: body.questionId, choice: body.choice },
        activityAnalysis: diagnosis,
      }, flags)
      return
    }
    yield await redrawn(turn)
    return
  }

  if (isSubmission(body)) {
    if (body.attemptId && (body.moduleId !== placement.module.id || body.exerciseId !== placement.exercise.id)) {
      flags.notice = 'The exercise changed. Open the original exercise to retry this submission.'
      yield await redrawn(turn)
      return
    }
    await adoptPlacement(turn)
    if (model.coLearner) yield { type: 'progress', stage: 'testing' }
    const report = await checkedSubmission(body.code, placement.exercise.tests, environment.sandbox)
    if (report.outcome === 'refused') {
      await environment.submissions.record({
        studentId,
        moduleId: placement.module.id,
        exerciseId: placement.exercise.id,
        code: body.code,
        results: [],
        outcome: 'refused',
        message: report.message,
      })
      await storeEvent(turn, report.message)
      flags.notice = report.message
      yield await redrawn(turn)
      return
    }
    if (!canTeach(turn)) throw new Error('The agents have no language model.')
    const submitted = await recordSubmission(turn, body, report.results)
    await countNewEvidence()
    if (submitted.replayed) {
      flags.notice = submissionSummary(submitted.results)
      yield await redrawn(turn)
      return
    }
    await storeEvent(turn, submissionSummary(submitted.results))
    yield* replyToWork(turn, {
      ...noSeenWork(),
      submission: { code: submitted.code, results: submitted.results },
      submissionEvidenceRef: submitted.failedSubmissionId,
    }, flags)
    return
  }

  if (isIdle(body)) {
    // The browser reports three quiet minutes in Practice mode. The Teacher checks in
    // once per quiet period, only on a Support sign, and only if the student allows it.
    // With the server flag off the sign is the plan alone, as before Spec 06.
    if (canTeach(turn) && await teacherCheckInsFor(turn) && await quietPeriodOpen(turn)) {
      const { sign } = await supportSignFor(turn)
      if (sign) {
        yield* checkIn(turn, sign, flags)
        return
      }
    }
    yield await redrawn(turn)
    return
  }

  if (isMessage(body)) {
    if (!canTeach(turn)) throw new Error('The agents have no language model.')
    if ((body.moduleId && body.moduleId !== placement.module.id) || (body.exerciseId && body.exerciseId !== placement.exercise.id)) {
      flags.notice = 'Open the original exercise to retry this message.'
      yield await redrawn(turn)
      return
    }
    await adoptPlacement(turn)
    const quote = messageQuote(body)
    const text = body.text.trim()
    const message = await conversations.appendMessage(studentId, placement.module.id, {
      author: 'student',
      approvedMove: null,
      text,
      exerciseId: placement.exercise.id,
      quote,
      ...(body.clientMessageId ? { clientMessageId: body.clientMessageId } : {}),
    })
    if (message.replayed) {
      yield await redrawn(turn)
      return
    }
    // The message is already committed. A lost activity insert should not
    // strand its reply or make a retry of the request run it again.
    await environment.activity.record({
      studentId,
      courseId: environment.courseId,
      type: 'message_sent',
      payload: { moduleId: placement.module.id, hasQuote: quote !== null },
    }).catch(() => {
      console.error('Could not record the message activity.')
    })
    const question = findQuestion(text)
    if (question !== null) {
      yield* answerFind(turn, quote ? `${question}\n${quote.text}` : question, quote ? `${quote.text}\n${text}` : text, flags)
      return
    }
    // While the agreed plan asks for the student's approach, their next message is it.
    const asking = await planStateFor(turn)
    const approachStep = asking?.plan.agreedAt ? asking.plan.steps[asking.progress.currentStep] : undefined
    if (approachStep?.kind === 'approach') {
      await environment.activity.record({
        studentId,
        courseId: environment.courseId,
        type: 'approach_written',
        payload: { moduleId: placement.module.id, exerciseId: approachStep.ref },
      })
    }
    yield* answer(turn, {
      ...noSeenWork(),
      draft: messageDraft(body),
      runOutput: messageRun(body),
      chatAnalysis: message.createdAt && chatWork(message.text.slice(0, 4_096)) ? {
        message: {
          source: 'student_message', id: message.id, studentId, courseId: course.id,
          moduleId: placement.module.id, exerciseId: placement.exercise.id,
        },
        time: message.recordedAt ?? message.createdAt,
        text: message.text.slice(0, 4_096),
      } : undefined,
    }, quote ? `${quote.text}\n${text}` : text, flags)
    return
  }

  throw new Error('The turn endpoint does not accept that event.')
}

// The Teacher's answer to recorded work: a submission, a Run or a quiz answer. While an
// Interview is open the work is kept and analysed as usual, and the Teacher says nothing.
async function* replyToWork(turn: TeachingTurn, seen: SeenWork, flags: TurnFlags): AsyncGenerator<InnerEvent> {
  if (!(await interviewing(turn))) {
    yield* answer(turn, seen, '', flags)
    return
  }
  flags.notice = teacherPausedReason
  scheduleAnalysisAfterNotice(turn, seen)
  yield await redrawn(turn)
}

function interviewing({ studentId, environment }: StudentTurn): Promise<boolean> {
  return interviewInProgress(environment.interviews, studentId, turnClock(environment))
}

// A proposing turn is allowed when no allowance is in use, or when this student still has one of
// the 60 turns for the Hanoi calendar day. The reservation happens before any agent is called.
async function proposingTurnAllowed({ studentId, environment }: StudentTurn): Promise<boolean> {
  return environment.dailyTurns.take(studentId, hanoiCalendarDay(turnClock(environment)))
}

// The first visit to a module. The Teacher speaks first: whatever it proposes, only a teaching move
// is spoken, and an introduction to the module stands in for any other.
async function* introduceModule(turn: TeachingTurn, flags: TurnFlags): AsyncGenerator<InnerEvent> {
  if (!(await proposingTurnAllowed(turn))) {
    flags.notice = dailyTurnLimitNotice
    yield await redrawn(turn, { mode: 'learn' })
    return
  }
  const seen = noSeenWork()
  const context = await teacherContext(turn, seen)
  const { trace } = yield* teacherReply(turn, {
    turnId: crypto.randomUUID(), context, seen, studentMessage: '',
    introduction: { type: 'explain_concept', scope: turn.placement.module.id },
  })
  yield await redrawn(turn, { mode: 'learn', pattern: context.learning.learningPattern, trace })
}

// The Teacher's answer to what the student just did, with the Co-learner's analysis before it when
// there is something to analyse, and the first learning plan after it when there is a sign for one.
async function* answer(
  turn: TeachingTurn,
  seen: SeenWork,
  studentMessage: string,
  flags: TurnFlags,
  // Set on a check-in after a Quiet period: the Support sign it spends, and what became of it.
  checkIn?: { sign: SupportSign, stale: boolean },
): AsyncGenerator<InnerEvent> {
  const { studentId, placement, environment } = turn
  if (!(await proposingTurnAllowed(turn))) {
    flags.notice = dailyTurnLimitNotice
    scheduleAnalysisAfterNotice(turn, seen)
    yield await redrawn(turn)
    return
  }
  // A failed Submission in this module whose Learning event the worker has not finished yet is
  // waited for, at most 3 s, so the Teacher does not teach from stale evidence (ADR 0025).
  if (!seen.submission) await awaitPendingSubmission(turn)
  const { context, records } = await teacherContextWithRecords(turn, seen)
  // A check-in is dropped if the student acted since the records its context came from, so
  // only activity that arrives during the turn counts.
  const activityBaseline = records.allActivity.length
  const turnId = crypto.randomUUID()
  yield* analyseForReply(turn, seen, context, turnId)
  const brief = await prepareRevision(turn, context)

  // The revision the Teacher's ruled move asks for, written once. A check-in writes it only after
  // the stale check: a dropped check-in changes no plan, and its own rows must not make it stale.
  let revision: readonly PlanStep[] | undefined
  async function applyRevision(): Promise<void> {
    const steps = revision
    revision = undefined
    if (!steps) return
    if (brief) await recordPlanningBrief(turn, turnId, brief, context.learning.learningPattern)
    await reviseTurnPlan(turn, context, steps, turnId)
  }

  const reply = yield* teacherReply(turn, {
    turnId, context, seen, studentMessage,
    mayRequestPlan: Boolean(studentMessage && environment.plans && !context.plan),
    guidance: context.learning.analysisUnavailable ? reviewGuidance(placement, seen) : undefined,
    research: brief ? context.researchFindings : undefined,
    async onMove(move) {
      if (move.type !== 'revise_plan') return
      revision = move.steps
      if (!checkIn) await applyRevision()
    },
    // Just before release the server recomputes the State version and the sign, and scans the
    // activity since the turn began. If any moved, the check-in is dropped.
    stillWanted: checkIn && (async () => {
      checkIn.stale = await checkInIsStale(turn, context, checkIn.sign, activityBaseline)
      if (!checkIn.stale) await applyRevision()
      return !checkIn.stale
    }),
  })
  // A check-in whose words could not be written was never checked for staleness; its ruled
  // revision still stands.
  if (!reply.dropped) await applyRevision()

  if (!context.plan && !reply.dropped && (reply.planRequested || failedTest(seen) || wrongQuizAnswer(seen))) {
    const plan = await ensurePlan(turn, { context, seen })
    if (reply.planRequested) {
      const text = plan && !plan.allStepsRetired ? 'I added a learning plan to the Learn panel.' : planFallback
      yield { type: 'text', author: 'teacher', delta: text }
      await environment.conversations.appendMessage(studentId, placement.module.id, {
        author: 'teacher', approvedMove: 'request_plan', text, exerciseId: placement.exercise.id,
      })
    }
  }
  const state = await redrawn(turn, { pattern: context.learning.learningPattern, trace: reply.trace })
  scheduleChatAnalysis(turn, seen, context, turnId)
  yield state
}

// The student's Find. It takes one of the daily turns like any other question, and a passage found
// is a first sign for a learning plan. It is no approach and no work for the Co-learner to read.
async function* answerFind(turn: TeachingTurn, query: string, studentMessage: string, flags: TurnFlags): AsyncGenerator<InnerEvent> {
  if (!(await proposingTurnAllowed(turn))) {
    flags.notice = dailyTurnLimitNotice
    yield await redrawn(turn)
    return
  }
  await awaitPendingSubmission(turn)
  const seen = noSeenWork()
  const context = await teacherContext(turn, seen)
  const reply = yield* teacherFind(turn, { turnId: crypto.randomUUID(), context, seen, studentMessage, query })
  if (!context.plan && reply.retrieved) await ensurePlan(turn, { context, seen })
  yield await redrawn(turn, { pattern: context.learning.learningPattern, trace: reply.trace })
}

// The Teacher speaks to a student who has gone quiet, spending the Support sign that allowed it.
async function* checkIn(turn: TeachingTurn, sign: SupportSign, flags: TurnFlags): AsyncGenerator<InnerEvent> {
  const { studentId, placement: { module, exercise }, environment } = turn
  const before = (await environment.conversations.messages(studentId, module.id)).length
  const spent = { sign, stale: false }
  try {
    yield* answer(turn, { ...noSeenWork(), supportSign: sign }, '', flags, spent)
  }
  finally {
    // Recorded after the Teacher's choice, even when the stream closes early, so the sign
    // is used once whether it spoke or not. A fixed fallback message counts as delivered.
    const spoke = (await environment.conversations.messages(studentId, module.id)).length > before
    const outcome = spent.stale ? 'stale' : spoke ? 'delivered' : 'silent'
    await environment.activity.record({
      studentId,
      courseId: environment.courseId,
      type: 'idle_check_in',
      payload: { moduleId: module.id, exerciseId: exercise.id, sign: recordedSign(sign), outcome },
    })
  }
}

// What the student is told to look at when their work could not be analysed and the Teacher has no
// approved move: a fixed first step, and the lecturer's own feedback when there is any.
function reviewGuidance(placement: Placement, seen: SeenWork): string {
  const { quizAnswer, submission } = seen
  const question = quizAnswer && placement.module.quiz.find(item => item.id === quizAnswer.questionId)
  const failedIndex = submission?.results.findIndex(test => !test.passed) ?? -1
  const test = submission?.results[failedIndex]
  const feedback = question && quizAnswer
    ? question.choiceFeedback?.[quizAnswer.choice as 0 | 1 | 2 | 3]
    : test && submissionCheckForResult(placement.exercise.tests, test, failedIndex)?.feedback
  const guidance = question ? quizReviewFallback : submission ? submissionReviewFallback : runReviewFallback
  return `${guidance}${feedback ? `\n\nLecturer feedback: ${feedback}` : ''}`
}

// Records an Editor snapshot the student and the server both allow, then has its draft analysed.
// The flag, ownership, the unlocked module and the hash shape are refused before the profile is
// read. Nothing about a refused snapshot is kept and no model is called.
async function acceptSnapshot(turn: StudentTurn, estimate: CourseEstimate, body: Record<string, unknown>): Promise<void> {
  const { studentId, placement: { course }, environment, model } = turn
  const moduleId = typeof body.moduleId === 'string' ? canonicalModuleId(body.moduleId) : ''
  const hash = typeof body.hash === 'string' ? body.hash : ''
  const named = typeof body.studentId === 'string' ? body.studentId : null
  const module = studyModule(course, moduleId)
  const exercise = module?.exercises.find(item => item.id === body.exerciseId)
  if (environment.editorSnapshotsOn === false || (named !== null && named !== studentId)) return
  if (!module || !exercise || !turn.standing.unlockedModuleIds.includes(module.id) || !/^[0-9a-f]{8}$/.test(hash)) return
  if (!(await editorObservationFor(turn))) return
  const eventId = crypto.randomUUID()
  const saved = await recordDiagnosticActivity(environment.activity, {
    studentId,
    courseId: course.id,
    type: 'editor_snapshot',
    payload: { eventId, exerciseId: exercise.id, hash },
  })
  const code = typeof body.code === 'string' ? body.code : ''
  if (saved !== 'stored' || !code.trim() || !model.coLearner) return
  scheduleSnapshotAnalysis(
    { ...turn, placement: { course, module, exercise }, standing: standingFor(estimate, module.id) },
    code,
    { source: 'snapshot', id: eventId, studentId, courseId: course.id, moduleId: module.id, exerciseId: exercise.id },
  )
}

async function editorObservationFor({ studentId, environment }: StudentTurn): Promise<boolean> {
  try {
    return (await environment.profile.read(studentId)).editorObservation === true
  }
  catch {
    return false
  }
}

// Stores a checked submission: the code and results, one evidence row, and an activity event. Every
// count comes from the sandbox, never from the browser. A retry with the same attempt id finds the
// first attempt's rows and says so.
async function recordSubmission(turn: StudentTurn, body: SubmissionRequest, checked: Extract<SandboxReport, { outcome: 'checked' }>['results']) {
  const { studentId, placement: { module, exercise }, environment } = turn
  const attempt = body.attemptId ? { submissionAttemptId: body.attemptId } : {}
  const place = { moduleId: module.id, exerciseId: exercise.id }
  const saved = await environment.submissions.record({
    studentId,
    ...place,
    code: body.code,
    results: checked,
    outcome: checked.every(result => result.passed) ? 'passed' : 'failed',
    message: null,
    ...attempt,
  })
  const tests = { testsPassed: saved.results.filter(result => result.passed).length, testsTotal: saved.results.length }
  const observation = await environment.evidence.append({ studentId, ...place, ...tests, ...attempt })
  await environment.activity.record({
    studentId,
    courseId: environment.courseId,
    type: 'submitted',
    payload: { ...place, ...tests, ...(body.attemptId ? { eventId: body.attemptId } : {}) },
  })
  return {
    code: saved.code,
    results: saved.results,
    failedSubmissionId: saved.outcome === 'failed' ? saved.id : undefined,
    replayed: observation.replayed === true,
  }
}

// A line about what happened, shown between the messages of the module's conversation.
async function storeEvent({ studentId, placement, environment }: StudentTurn, text: string): Promise<void> {
  await environment.conversations.appendMessage(studentId, placement.module.id, {
    author: 'event',
    approvedMove: null,
    text,
    exerciseId: placement.exercise.id,
  })
}

// Marks a quiz answer and reports whether this call stored it, whether the
// choice submitted was correct, and whether it put a stored wrong answer right.
// The resume point is already settled on this module by viewPlacement, so a quiz
// answer writes nothing beyond its own ledger row and event message.
async function recordQuizAnswer(turn: StudentTurn, event: QuizAnswerRequest): Promise<{ stored: boolean, correct: boolean, previousCorrect: boolean } | null> {
  const { studentId, placement, environment } = turn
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
  const recorded = await environment.quizAnswers.record({
    studentId,
    moduleId: module.id,
    questionId: question.id,
    choice: event.choice,
    correct,
  })
  // The ledger row and the event message are written for the first answer only;
  // later choices the student makes to explore change neither.
  if (recorded.stored) {
    await storeEvent(turn, quizEventText(index + 1, event.choice, correct))
  }
  return { stored: recorded.stored, correct, previousCorrect: recorded.row.correct }
}

async function recordQuizPractice(turn: StudentTurn, event: QuizAnswerRequest, analysisEnabled: boolean): Promise<{ resolved: boolean, retried: boolean, analysis?: ActivityAnalysis, activityUnavailable?: true } | undefined> {
  const { studentId, placement, environment } = turn
  const { module } = placement
  const eventId = event.practiceEventId
  if (!eventId || canonicalModuleId(event.moduleId) !== module.id || !isChoiceIndex(event.choice)) return
  const question = module.quiz.find(item => item.id === event.questionId)
  if (!question) return
  const first = (await environment.quizAnswers.forStudentModule(studentId, module.id)).find(row => row.questionId === question.id)
  if (!first || first.correct || first.retry?.correct) return
  const correct = event.choice === question.correctIndex
  // The retry is evidence for mastery (ADR 0019), written before the activity row
  // so a failed activity write still leaves the ledger right.
  const { stored: retried } = await environment.quizAnswers.recordRetry({
    studentId, moduleId: module.id, questionId: question.id, choice: event.choice, correct, eventId,
  })
  const previousCorrect = correct && await answeredBefore(turn, question.id, first.correct)
  const saved = await recordQuizActivity(turn, event, correct, true, eventId, analysisEnabled && !correct)
  if (saved === null) return { resolved: false, retried, activityUnavailable: true }
  if (saved !== 'stored') return { resolved: false, retried }
  return {
    retried,
    resolved: correct && !previousCorrect,
    analysis: analysisEnabled && !correct ? quizAnalysis(turn, event, eventId) : undefined,
  }
}

function recordQuizActivity(turn: StudentTurn, event: QuizAnswerRequest, correct: boolean, repeat: boolean, eventId?: string, keepChoice = Boolean(eventId)) {
  const { studentId, placement, environment } = turn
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
  return keepChoice ? recordDiagnosticActivity(environment.activity, entry) : environment.activity.record(entry)
}

function quizAnalysis(turn: StudentTurn, event: QuizAnswerRequest, eventId: string): ActivityAnalysis | undefined {
  const { studentId, placement } = turn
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
async function answeredBefore(turn: StudentTurn, questionId: string, storedCorrect: boolean): Promise<boolean> {
  const { studentId, placement, environment } = turn
  const rows = await environment.activity.forStudent(studentId)
  const latest = rows
    .filter(row => row.type === 'quiz_answered'
      && row.courseId === placement.course.id
      && row.payload.moduleId === placement.module.id
      && row.payload.questionId === questionId
      && typeof row.payload.correct === 'boolean')
    .at(-1)
  return typeof latest?.payload.correct === 'boolean' ? latest.payload.correct : storedCorrect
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

async function adoptPlacement(turn: StudentTurn): Promise<void> {
  const { studentId, placement, environment } = turn
  await environment.conversations.saveResumePoint(studentId, {
    moduleId: placement.module.id,
    exerciseId: placement.exercise.id,
  })
}

// The exercise's own tests, never the counts the browser sent.
async function checkedSubmission(
  code: string,
  tests: readonly { name: string, expression: string, expected: string }[],
  sandbox: Sandbox,
): Promise<SandboxReport> {
  const report = await sandbox.check({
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
