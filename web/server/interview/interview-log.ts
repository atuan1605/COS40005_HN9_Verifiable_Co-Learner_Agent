import type { InterviewLog } from '../../shared/interview'
import type { StoredInterview } from '../storage/interview-store'

// The log as a page receives it: the questions and answers, and nothing the server keeps beside
// them. Fields are named one by one, so nothing added to storage is sent by accident.
export function interviewLog({ id, questionCount, startedAt, endedAt, endReason, turns }: StoredInterview): InterviewLog {
  return {
    id,
    questionCount,
    startedAt,
    endedAt,
    endReason,
    turns: turns.map(({ number, question, askedAt, answer, answeredAt, pasted }) => ({ number, question, askedAt, answer, answeredAt, pasted })),
  }
}
