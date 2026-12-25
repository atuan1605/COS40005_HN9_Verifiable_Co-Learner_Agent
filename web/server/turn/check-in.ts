import type { ActivityRow } from '../activity-recorder'
import type { TeacherContext } from '../agents'
import { recordedSign, supportSign, type RecordedSign, type SupportSign } from '../co-learner'
import { learningRecordsAndContext, type Placement, type StudentPlace } from './student-turn'

// Whether the Teacher may speak to a quiet student unasked, and why (Spec 06).

// A student who switched Teacher check-ins off is never spoken to unasked, and the server flag
// turns them off for everyone. An unreadable profile counts as off, so a failed read never
// overrides a student's "off".
export async function teacherCheckInsFor(turn: Pick<StudentPlace, 'studentId' | 'environment'>): Promise<boolean> {
  const { studentId, environment } = turn
  if (environment.teacherCheckInsOn === false) return false
  try {
    return (await environment.profile.read(studentId)).teacherCheckIns !== false
  }
  catch {
    return false
  }
}

// Whether the student has been quiet since the Teacher last checked in: the last
// check-in is ended by any activity of theirs after it, going quiet again aside.
export async function quietPeriodOpen(turn: StudentPlace): Promise<boolean> {
  const { studentId, environment } = turn
  const events = await environment.activity.forStudent(studentId)
  const lastCheckIn = events.findLastIndex(event => event.type === 'idle_check_in')
  if (lastCheckIn === -1) return true
  return events.slice(lastCheckIn + 1).some(event => event.type !== 'went_idle' && event.type !== 'idle_check_in')
}

// The Co-learner's Support sign for the current module, from its verified records and the
// signs earlier check-ins used, together with the state version it was read at.
export async function supportSignFor(turn: StudentPlace): Promise<{ sign: SupportSign | null, stateVersion: string | undefined }> {
  const { placement } = turn
  const moduleId = placement.module.id
  // One read of the records, bracketed by the State version: the signs already used and the sign
  // itself both describe it.
  const { context: learning, records } = await learningRecordsAndContext(turn)
  const inModule = (row: { moduleId: string }) => row.moduleId === moduleId
  const used = records.allActivity
    .filter(event => event.type === 'idle_check_in' && event.payload.moduleId === moduleId && isRecordedSign(event.payload.sign))
    .map(event => ({ sign: event.payload.sign as RecordedSign, time: event.time }))
  // The Learning context carries the verified Recurring mistakes in the current module, which
  // the sign offers. Standing is never re-derived here: only `verified` ones are passed on.
  const recurringMistakes = (learning.recurringMistakes ?? [])
    .filter(mistake => mistake.standing === 'verified' && inModule(mistake))
    .map(mistake => ({ moduleId: mistake.moduleId, kind: mistake.kind }))
  const sign = supportSign({
    submissions: records.submissions.filter(inModule),
    // A right retry answers the question, as a right first answer does.
    quizAnswers: records.quizAnswers.filter(inModule).flatMap(row => [
      row,
      ...(row.retry?.correct ? [{ questionId: row.questionId, correct: true, time: row.retry.time }] : []),
    ]),
    recurringMistakes,
    failureLimit: placement.course.failuresBeforeRevision,
    used,
  })
  return { sign, stateVersion: learning.stateVersion }
}

// Whether the check-in is stale by the time it would be released: the State version or the
// sign changed, or the student has a Submission, a message or a module or exercise change
// since the turn's activity baseline.
export async function checkInIsStale(turn: StudentPlace, context: TeacherContext, sign: SupportSign, activityBaseline: number): Promise<boolean> {
  const { studentId, placement, environment } = turn
  const fresh = await supportSignFor(turn)
  if (fresh.stateVersion !== context.learning.stateVersion) return true
  if (!fresh.sign || !sameRecordedSign(recordedSign(fresh.sign), recordedSign(sign))) return true
  const events = await environment.activity.forStudent(studentId)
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
