import type { ActivityRow } from '../activity-recorder'
import { parseLearningEvent, type ChatAnalysis, type LearningEvent } from '../co-learner'
import { canonicalModuleId, studyModule } from '../course'
import { legacyUnlocksFor, readStoredMastery, standingFor, storedCourseEstimate, type CourseStanding } from '../student-model'
import { supportSignFor, teacherCheckInsFor } from './check-in'
import { coLearnerRequest } from './co-learner-analysis'
import { learningScope, noSeenWork, teacherContext, type StudentPlace, type StudentTurn } from './student-turn'
import { UnknownExerciseError } from './turn-errors'
import type { TurnEnvironment, TurnModel, TurnSource } from './turn-environment'

// One queued message: its queue id and its body as sent.
interface QueuedLearningEvent {
  messageId: string
  body: unknown
}

// The one entry point for queued Learning events: the Lambda handler, the tests and the benchmark
// all call it (ADR 0025). Each event is analysed on its own, with the administrator's settings read
// for it, so one failure does not hold up the others. It returns the queue ids that failed, which
// SQS delivers again and, after three receives, moves to the dead-letter queue. An event this
// server cannot read, such as an unknown schema version, fails the same way. A model timeout or a
// blocked analysis is a recorded outcome, not a failure, so it is never delivered again.
export async function processLearningEvents(
  events: readonly QueuedLearningEvent[],
  source: TurnSource,
): Promise<{ failed: string[] }> {
  const settled = await Promise.allSettled(events.map(async (queued) => {
    const event = parseLearningEvent(queued.body)
    if (!event) throw new Error('The Learning event cannot be read by this server.')
    await analyseLearningEvent(event, source.environment, await source.modelFor(event.studentId))
  }))
  const failed = settled.flatMap((result, index) => {
    if (result.status === 'fulfilled') return []
    const message = result.reason instanceof Error ? result.reason.message : String(result.reason)
    console.error(`Could not process Learning event ${events[index]!.messageId}: ${message}`)
    return [events[index]!.messageId]
  })
  return { failed }
}

// The worker's analysis of one Learning event: the place, standing and Learning context are
// read back from the records, and the same Co-learner call as the turn's writes the same run and
// decision. A read that fails throws, so the queue delivers the event again.
async function analyseLearningEvent(event: LearningEvent, environment: TurnEnvironment, model: TurnModel): Promise<void> {
  const { coLearner } = model
  if (!coLearner) throw new Error('The Co-learner is unavailable.')
  const place = await placeOfEvent(event, environment)
  const turn: StudentTurn = { ...place, standing: await storedStanding(place), model }
  const scope = learningScope(turn)
  if (event.kind === 'evidence') {
    const context = await teacherContext(turn, noSeenWork())
    await coLearner.analyseEvidence(scope, { source: 'submission', evidenceRef: event.evidenceRef },
      { ...coLearnerRequest(turn, event.turnId, context), throwOnStorageFailure: true })
    return
  }
  const message = (await environment.conversations.messages(event.studentId, scope.moduleId)).find(item => item.id === event.evidenceRef)
  if (!message?.createdAt) throw new Error('The Learning event names a message that is not stored.')
  const chat: ChatAnalysis = {
    message: { source: 'student_message', id: message.id, studentId: event.studentId, courseId: scope.courseId, moduleId: scope.moduleId, exerciseId: scope.exercise.id },
    time: message.createdAt,
    text: message.text.slice(0, 4_096),
  }
  const context = await teacherContext(turn, { ...noSeenWork(), chatAnalysis: chat })
  await coLearner.analyseMessage(scope, chat, { ...coLearnerRequest(turn, event.turnId, context), throwOnStorageFailure: true })
}

// The module and exercise a Learning event is about, in the course as it stands now.
async function placeOfEvent(event: LearningEvent, environment: TurnEnvironment): Promise<StudentPlace> {
  // The stores are bound to one course; an event for another cannot be read through them.
  if (event.courseId !== environment.courseId) throw new Error('The Learning event names a course this worker does not serve.')
  const course = await environment.courses.course(event.courseId)
  const module = studyModule(course, event.moduleId)
  const exercise = module?.exercises.find(item => item.id === event.exerciseId)
  if (!module || !exercise) throw new UnknownExerciseError()
  return { studentId: event.studentId, placement: { course, module, exercise }, environment }
}

// The standing the student is shown: their stored mastery (ADR 0008), rebuilt from the ledger only
// when a module has no row, and the unlocks recorded so far. The worker unlocks nothing itself.
async function storedStanding({ studentId, placement: { course, module }, environment }: StudentPlace): Promise<CourseStanding> {
  const [evidence, recorded] = await Promise.all([environment.evidence.forStudent(studentId), environment.unlocks.forStudent(studentId)])
  const stored = await readStoredMastery(course, evidence, studentId, environment.mastery)
  return standingFor(storedCourseEstimate(course, stored, [...recorded, ...legacyUnlocksFor(course, evidence)]), module.id)
}

// Whether a proactive intervention (Spec 06) produced from a Learning event may still be
// delivered (ADR 0025). The worker delivers none today; any it comes to deliver calls this first.
// The situation is read again from the records, not from the event: the student must not have
// asked anything, passed the exercise, moved to another exercise or been checked in on in this
// module since the event was created, so an older event that arrives late, or the same event
// delivered twice, finds the newer activity and delivers nothing. The Support sign is then
// chosen again from the current state, whatever State version the event carried; none means no
// intervention.
export async function learningEventInterventionEligible(event: LearningEvent, environment: TurnEnvironment): Promise<boolean> {
  // A student who switched Teacher check-ins off is never spoken to unasked, whichever path
  // would have spoken (Spec 06). The rollback flag still leaves the plan-only sign in force.
  if (!(await teacherCheckInsFor({ studentId: event.studentId, environment }))) return false
  const place = await placeOfEvent(event, environment)
  const since = Date.parse(event.createdAt)
  const later = (await environment.activity.forStudent(event.studentId)).filter(row => Date.parse(row.time) > since)
  const passed = (row: ActivityRow) => row.type === 'submitted' && row.moduleId === event.moduleId
    && typeof row.payload.testsTotal === 'number' && row.payload.testsPassed === row.payload.testsTotal
  if (later.some(row => row.type === 'message_sent' || passed(row) || (row.type === 'idle_check_in' && row.moduleId === event.moduleId))) return false
  const point = await environment.conversations.resumePoint(event.studentId)
  if (point && (canonicalModuleId(point.moduleId) !== event.moduleId || point.exerciseId !== event.exerciseId)) return false
  return (await supportSignFor(place)).sign !== null
}
