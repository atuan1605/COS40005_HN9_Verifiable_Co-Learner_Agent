import { randomUUID } from 'node:crypto'
import { interviewQuestions } from '../../shared/interview'
import type { InterviewStore, StoredInterview } from './interview-store'

const claimLapses = 5 * 60_000

// The Interviews of one course in memory, behaving as the database functions do.
export function createMemoryInterviewStore({ now = () => new Date(), questionCount = interviewQuestions.default }: {
  // The clock that decides a start and an analysis claim, as the database's does.
  now?: () => Date
  questionCount?: number
} = {}): InterviewStore & { usage: Map<string, { input: number, output: number }> } {
  let count: number = questionCount
  const startBy = new Map<string, string>()
  // In the order they started.
  const interviews: StoredInterview[] = []
  const claimedAt = new Map<string, number>()
  const usage = new Map<string, { input: number, output: number }>()

  const byId = (id: string) => interviews.find(interview => interview.id === id)
  const openOf = (studentId: string) => interviews.find(interview => interview.studentId === studentId && interview.endedAt === null)
  const stored = (id: string) => {
    const interview = byId(id)
    if (!interview) throw new Error('No such Interview')
    return interview
  }
  const copy = (interview: StoredInterview) => structuredClone(interview)

  return {
    usage,
    async questionCount() {
      return count
    },
    async setQuestionCount(next) {
      count = next
    },
    async locks(studentIds) {
      return studentIds.map(studentId => ({ studentId, startBy: startBy.get(studentId) ?? null }))
    },
    async unlock(studentIds, until) {
      for (const studentId of studentIds) {
        if (!openOf(studentId)) startBy.set(studentId, new Date(until).toISOString())
      }
    },
    async lock(studentIds) {
      for (const studentId of studentIds) startBy.delete(studentId)
    },
    async start(studentId) {
      const open = openOf(studentId)
      if (open) return copy(open)
      const until = startBy.get(studentId)
      const time = now()
      if (until === undefined || time.getTime() > Date.parse(until)) return null
      startBy.delete(studentId)
      const interview: StoredInterview = {
        id: randomUUID(),
        studentId,
        questionCount: count,
        startedAt: time.toISOString(),
        endedAt: null,
        endReason: null,
        turns: [],
        analysisStatus: 'none',
        analysis: null,
      }
      interviews.push(interview)
      return copy(interview)
    },
    async forStudents(studentIds) {
      return interviews.filter(interview => studentIds.includes(interview.studentId)).reverse().map(copy)
    },
    async read(interviewId) {
      const interview = byId(interviewId)
      return interview ? copy(interview) : null
    },
    async openSince(studentId) {
      const open = openOf(studentId)
      if (!open) return null
      const answered = open.turns.flatMap(turn => turn.answeredAt === null ? [] : [turn.answeredAt])
      return [open.startedAt, ...answered].sort().at(-1)!
    },
    async addQuestion(interviewId, question) {
      const interview = stored(interviewId)
      if (interview.endedAt === null && !interview.turns.some(turn => turn.number === question.number)) {
        interview.turns.push({ ...question, askedAt: new Date(question.askedAt).toISOString(), answer: null, answeredAt: null, pasted: false })
        interview.turns.sort((left, right) => left.number - right.number)
      }
      return copy(interview)
    },
    async answer(interviewId, number, { text, at, pasted }) {
      const interview = stored(interviewId)
      const turn = interview.turns.find(candidate => candidate.number === number)
      if (interview.endedAt === null && turn && turn.answer === null) {
        Object.assign(turn, { answer: text, answeredAt: new Date(at).toISOString(), pasted })
      }
      return copy(interview)
    },
    async end(interviewId, reason, at) {
      const interview = stored(interviewId)
      if (interview.endedAt === null) {
        interview.endedAt = new Date(at).toISOString()
        interview.endReason = reason
        interview.analysisStatus = interview.turns.some(turn => turn.answer !== null) ? 'pending' : 'none'
      }
      return copy(interview)
    },
    async claimAnalysis(interviewId) {
      const interview = byId(interviewId)
      if (!interview) return false
      const claim = claimedAt.get(interviewId)
      const free = interview.analysisStatus === 'failed'
        || (interview.analysisStatus === 'pending' && (claim === undefined || claim < now().getTime() - claimLapses))
      if (!free) return false
      interview.analysisStatus = 'pending'
      claimedAt.set(interviewId, now().getTime())
      return true
    },
    async saveAnalysis(interviewId, analysis) {
      const interview = byId(interviewId)
      if (!interview || (interview.analysisStatus !== 'pending' && interview.analysisStatus !== 'failed')) return
      interview.analysisStatus = analysis ? 'ready' : 'failed'
      interview.analysis = structuredClone(analysis)
      claimedAt.delete(interviewId)
    },
    async addUsage(interviewId, { input, output }) {
      const total = usage.get(interviewId) ?? { input: 0, output: 0 }
      usage.set(interviewId, { input: total.input + (input ?? 0), output: total.output + (output ?? 0) })
    },
  }
}
