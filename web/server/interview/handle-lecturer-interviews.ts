import { z } from 'zod'
import { interviewQuestions, interviewStartMinutes, type LecturerInterviewView } from '../../shared/interview'
import { defaultCourseId } from '../course'
import { isLecturer, LecturerError } from '../lecturer/handle-lecturer'
import type { InterviewStore } from '../storage/interview-store'
import type { LecturerStore } from '../storage/lecturer-store'
import { startPendingAnalyses, type InterviewAnalysisWork } from './analysis'
import { interviewState } from './lock-state'
import { settledInterviews } from './settle'

const studentNumbers = z.union([z.literal('all'), z.array(z.string()).min(1, 'Name at least one student, or all.')], { error: 'Name at least one student, or all.' })

function whole({ min, max }: { min: number, max: number }, message: string) {
  const error = `${message} must be a whole number from ${min} to ${max}.`
  return z.number({ error }).int(error).min(min, error).max(max, error)
}

const changeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('unlock'), studentNumbers, minutes: whole(interviewStartMinutes, 'The minutes to start') }),
  z.object({ action: z.literal('lock'), studentNumbers }),
  z.object({ action: z.literal('set_question_count'), questionCount: whole(interviewQuestions, 'The number of questions') }),
], { error: 'Unknown action.' })

export interface LecturerInterviewsRequest {
  email: string | null
  lecturerEmails: string
  lecturers: Pick<LecturerStore, 'forLecturer'>
  interviews: (courseId: string) => InterviewStore
  // The posted `LecturerInterviewRequest`, unchecked; absent on a read.
  change?: unknown
  now?: () => Date
  analysis?: InterviewAnalysisWork
}

// The Interview locks of the owned course's enrolled students, read and changed by its lecturer.
export async function handleLecturerInterviews(request: LecturerInterviewsRequest): Promise<LecturerInterviewView> {
  const email = request.email?.trim().toLowerCase()
  if (!email) throw new LecturerError(401, 'Sign in required')
  if (!isLecturer(email, request.lecturerEmails)) throw new LecturerError(403, 'Lecturer access required')
  const course = (await request.lecturers.forLecturer(email)).find(record => record.id === defaultCourseId)
  if (!course) throw new LecturerError(404, 'Course not found')
  const store = request.interviews(course.id)
  const now = request.now?.() ?? new Date()
  const everyone = course.students.map(student => student.id)

  if (request.change !== undefined) {
    const parsed = changeSchema.safeParse(request.change)
    if (!parsed.success) throw new LecturerError(400, parsed.error.issues[0]!.message)
    const change = parsed.data
    if (change.action === 'set_question_count') {
      await store.setQuestionCount(change.questionCount)
    }
    else {
      const ids = change.studentNumbers === 'all'
        ? everyone
        : change.studentNumbers.map((number) => {
            const student = course.students.find(candidate => candidate.studentNumber === number)
            if (!student) throw new LecturerError(404, `No student ${number} is enrolled in your course.`)
            return student.id
          })
      // Settled first, so an abandoned Interview neither blocks an unlock nor counts as locked by the lecturer.
      await settledInterviews(store, ids, now)
      if (change.action === 'unlock') {
        await store.unlock(ids, new Date(now.getTime() + change.minutes * 60_000).toISOString())
      }
      else {
        // Locked before the open ones are read, so none starts in between.
        await store.lock(ids)
        for (const interview of await store.forStudents(ids)) {
          if (interview.endedAt === null) await store.end(interview.id, 'locked_by_lecturer', now.toISOString())
        }
      }
    }
  }

  const interviews = await settledInterviews(store, everyone, now)
  await startPendingAnalyses(store, interviews, request.analysis)
  const locks = new Map((await store.locks(everyone)).map(lock => [lock.studentId, lock.startBy]))
  return {
    now: now.toISOString(),
    questionCount: await store.questionCount(),
    students: course.students.map(({ id, studentNumber }) => {
      const own = interviews.filter(interview => interview.studentId === id)
      const ended = own.flatMap(interview => interview.endedAt === null ? [] : [interview.endedAt]).sort()
      const startBy = locks.get(id) ?? null
      const state = interviewState({ startBy, open: own.length > ended.length }, now)
      return {
        studentNumber,
        state,
        startBy: state === 'unlocked' ? startBy : null,
        finished: ended.length,
        lastEndedAt: ended.at(-1) ?? null,
      }
    }),
  }
}
