import { createClient } from '@supabase/supabase-js'
import type { InterviewStore, StoredInterview } from './interview-store'

// One database function, called by name with named arguments.
export type InterviewRpc = (name: string, args: Record<string, unknown>) => Promise<unknown>

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The database writes times with its own offset and precision.
const iso = (time: string) => new Date(time).toISOString()
const isoOrNull = (time: string | null) => time === null ? null : iso(time)

function present(interview: StoredInterview): StoredInterview {
  return {
    ...interview,
    startedAt: iso(interview.startedAt),
    endedAt: isoOrNull(interview.endedAt),
    turns: interview.turns.map(turn => ({ ...turn, askedAt: iso(turn.askedAt), answeredAt: isoOrNull(turn.answeredAt) })),
  }
}

// The Interviews of one course, every read and change being one database function.
export function createInterviewStoreOnRpc(rpc: InterviewRpc, courseId: string): InterviewStore {
  const call = <Result>(name: string, args: Record<string, unknown> = {}) =>
    rpc(name, { p_course: courseId, ...args }) as Promise<Result>
  const changed = async (name: string, args: Record<string, unknown>) => {
    const interview = await call<StoredInterview | null>(name, args)
    if (!interview) throw new Error('No such Interview')
    return present(interview)
  }

  return {
    questionCount: () => call<number>('interview_question_count'),
    async setQuestionCount(count) {
      await call('set_interview_question_count', { p_count: count })
    },
    async locks(studentIds) {
      const rows = await call<{ studentId: string, startBy: string | null }[]>('interview_locks_of', { p_students: [...studentIds] })
      return rows.map(row => ({ studentId: row.studentId, startBy: isoOrNull(row.startBy) }))
    },
    async unlock(studentIds, startBy) {
      await call('unlock_interviews', { p_students: [...studentIds], p_start_by: startBy })
    },
    async lock(studentIds) {
      await call('lock_interviews', { p_students: [...studentIds] })
    },
    async start(studentId) {
      const interview = await call<StoredInterview | null>('start_interview', { p_student: studentId })
      return interview && present(interview)
    },
    async forStudents(studentIds) {
      const interviews = await call<StoredInterview[]>('interviews_of', { p_students: [...studentIds] })
      return interviews.map(present)
    },
    async read(interviewId) {
      // An id from a request may be anything; the database would fail on one that is no uuid.
      if (!uuid.test(interviewId)) return null
      const interview = await call<StoredInterview | null>('read_interview', { p_interview: interviewId })
      return interview && present(interview)
    },
    async openSince(studentId) {
      return isoOrNull(await call<string | null>('interview_open_since', { p_student: studentId }))
    },
    addQuestion: (interviewId, question) => changed('add_interview_question', {
      p_interview: interviewId,
      p_number: question.number,
      p_question: question.question,
      p_asked_at: question.askedAt,
      p_module: question.moduleId,
      p_not_yet_studied: question.notYetStudied,
    }),
    answer: (interviewId, number, { text, at, pasted }) => changed('answer_interview_question', {
      p_interview: interviewId,
      p_number: number,
      p_answer: text,
      p_answered_at: at,
      p_pasted: pasted,
    }),
    end: (interviewId, reason, at) => changed('end_interview', { p_interview: interviewId, p_reason: reason, p_ended_at: at }),
    claimAnalysis: interviewId => call<boolean>('claim_interview_analysis', { p_interview: interviewId }),
    async saveAnalysis(interviewId, analysis) {
      await call('save_interview_analysis', { p_interview: interviewId, p_analysis: analysis })
    },
    async addUsage(interviewId, { input, output }) {
      await call('add_interview_usage', { p_interview: interviewId, p_input: input, p_output: output })
    },
  }
}

export function createSupabaseInterviewStore({ url, secretKey, courseId }: {
  url: string
  secretKey: string
  courseId: string
}): InterviewStore {
  const supabase = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return createInterviewStoreOnRpc(async (name, args) => {
    const result = await supabase.rpc(name, args)
    if (result.error) throw new Error(result.error.message)
    return result.data
  }, courseId)
}
