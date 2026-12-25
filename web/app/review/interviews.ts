import { shallowRef } from 'vue'
import type { InterviewEndReason, InterviewTurn, StaffInterview, StaffInterviews } from '#shared/interview'

// The Staff review's Interviews section: how its rows read, and when the record is fetched.

export function timeTakenText({ askedAt, answeredAt }: InterviewTurn): string | null {
  if (!answeredAt) return null
  const seconds = Math.max(0, Math.round((Date.parse(answeredAt) - Date.parse(askedAt)) / 1000))
  const minutes = Math.floor(seconds / 60)
  return minutes ? `${minutes} min ${seconds % 60} s` : `${seconds} s`
}

const endReasons: Record<InterviewEndReason, string> = {
  completed: 'All questions answered',
  ended_by_student: 'Ended by the student',
  locked_by_lecturer: 'Locked by the lecturer',
  abandoned: 'Left unfinished',
}

export function interviewOutcome({ endReason, turns, questionCount }: StaffInterview): string {
  const answered = turns.filter(turn => turn.answer !== null).length
  return `${endReason ? endReasons[endReason] : 'In progress'} · ${answered} of ${questionCount} answered`
}

// The words standing in for an analysis that is not ready. Null when it is ready, and when the
// reader was sent none at all, so an administrator sees nothing about one.
export function analysisNote({ analysis, endedAt }: StaffInterview): string | null {
  if (!analysis || analysis.status === 'ready') return null
  if (analysis.status === 'pending') return 'The analysis is being written.'
  if (analysis.status === 'failed') return 'The analysis could not be written.'
  return endedAt ? 'There are no answers, so there is no analysis.' : 'The analysis is written after the Interview ends.'
}

export interface StaffInterviewsApi {
  read: () => Promise<StaffInterviews>
  retry: (interviewId: string) => Promise<StaffInterviews>
}

// Reading is an opening that the staff access log keeps, so it happens when the reader opens the
// section and again only when they ask.
export function createStaffInterviews(api: StaffInterviewsApi) {
  const data = shallowRef<StaffInterviews | null>(null)
  const pending = shallowRef(false)
  const failed = shallowRef(false)
  // The Interview whose analysis is being asked for again, and the one where that failed.
  const retrying = shallowRef<string | null>(null)
  const retryFailed = shallowRef<string | null>(null)

  async function reload() {
    if (pending.value) return
    pending.value = true
    failed.value = false
    try {
      data.value = await api.read()
    }
    catch {
      failed.value = true
    }
    finally {
      pending.value = false
    }
  }

  async function open() {
    if (!data.value) await reload()
  }

  async function retry(interviewId: string) {
    if (retrying.value) return
    retrying.value = interviewId
    retryFailed.value = null
    try {
      data.value = await api.retry(interviewId)
    }
    catch {
      retryFailed.value = interviewId
    }
    finally {
      retrying.value = null
    }
  }

  return { data, pending, failed, retrying, retryFailed, open, reload, retry }
}
