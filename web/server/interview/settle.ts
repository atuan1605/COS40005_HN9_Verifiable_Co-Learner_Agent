import { interviewAbandonedHours } from '../../shared/interview'
import type { InterviewStore, StoredInterview } from '../storage/interview-store'

// The 24-hour rule, applied wherever an Interview is read: one with no answer for that long ends
// now, and is analysed from here on. Every flow reads Interviews through this.
export async function settleInterview(store: InterviewStore, interview: StoredInterview, now: Date): Promise<StoredInterview> {
  if (interview.endedAt !== null) return interview
  const answered = interview.turns.flatMap(turn => turn.answeredAt === null ? [] : [Date.parse(turn.answeredAt)])
  const lastAnswer = Math.max(Date.parse(interview.startedAt), ...answered)
  if (now.getTime() - lastAnswer < interviewAbandonedHours * 3_600_000) return interview
  return store.end(interview.id, 'abandoned', now.toISOString())
}

// Every Interview of these students, newest first, as it stands now.
export async function settledInterviews(store: InterviewStore, studentIds: readonly string[], now: Date): Promise<StoredInterview[]> {
  const interviews = await store.forStudents(studentIds)
  return Promise.all(interviews.map(interview => settleInterview(store, interview, now)))
}
