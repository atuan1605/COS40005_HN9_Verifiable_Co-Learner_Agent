import { interviewAbandonedHours } from '../../shared/interview'
import type { InterviewStore, StoredInterview } from '../storage/interview-store'

// Whether this moment is long enough after the last answer for the Interview to be abandoned.
export function abandonedBy(lastHeard: number, now: Date): boolean {
  return now.getTime() - lastHeard >= interviewAbandonedHours * 3_600_000
}

// Whether the student has an Interview in progress, so the Teacher writes nothing for them. It
// ends nothing: a page's read does that. When it cannot be read the Teacher is not paused, so a
// fault in InterOn never stops the course.
export async function interviewInProgress(store: Pick<InterviewStore, 'openSince'>, studentId: string, now: Date): Promise<boolean> {
  let since: string | null
  try {
    since = await store.openSince(studentId)
  }
  catch (error) {
    console.error('Could not read whether an Interview is open.', error)
    return false
  }
  return since !== null && !abandonedBy(Date.parse(since), now)
}

// The 24-hour rule, applied wherever an Interview is read: one with no answer for that long ends
// now, and is analysed from here on. Every flow reads Interviews through this.
export async function settleInterview(store: InterviewStore, interview: StoredInterview, now: Date): Promise<StoredInterview> {
  if (interview.endedAt !== null) return interview
  const answered = interview.turns.flatMap(turn => turn.answeredAt === null ? [] : [Date.parse(turn.answeredAt)])
  const lastAnswer = Math.max(Date.parse(interview.startedAt), ...answered)
  if (!abandonedBy(lastAnswer, now)) return interview
  return store.end(interview.id, 'abandoned', now.toISOString())
}

// Every Interview of these students, newest first, as it stands now.
export async function settledInterviews(store: InterviewStore, studentIds: readonly string[], now: Date): Promise<StoredInterview[]> {
  const interviews = await store.forStudents(studentIds)
  return Promise.all(interviews.map(interview => settleInterview(store, interview, now)))
}
