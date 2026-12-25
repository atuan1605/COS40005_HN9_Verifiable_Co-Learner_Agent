// The quiz-answer ledger: one append-only row per question a student answers,
// server only, plus the retries of a question first answered wrongly, until one
// is right (ADR 0019). Both are evidence for mastery; choices on a question
// already answered right are never written. Like the evidence ledger, it is
// marked on the server so the answer key never has to reach the client first.

import type { TimedObservation } from '../student-model'

export interface NewQuizAnswer {
  studentId: string
  moduleId: string
  questionId: string
  // The choice index the student picked, 0 to 3.
  choice: number
  // Whether that choice was the correct one, decided on the server.
  correct: boolean
}

export interface QuizAnswerRow {
  time: string
  studentId: string
  moduleId: string
  questionId: string
  choice: number
  correct: boolean
  // The latest retry of a question first answered wrongly, when there is one.
  retry?: QuizRetry
}

export interface QuizRetry {
  time: string
  choice: number
  correct: boolean
}

export interface NewQuizRetry extends NewQuizAnswer {
  // The client's id for this retry, so a resent retry is written once.
  eventId: string
}

// The result of recording an answer: the stored row, and whether this call is
// the one that stored it. A second answer to a question that already has one is
// `stored: false` and returns the first answer unchanged.
export interface RecordedQuizAnswer {
  row: QuizAnswerRow
  stored: boolean
}

export interface QuizAnswerStore {
  // Records the first answer to a question. If the question already has an
  // answer, nothing is written and the existing row comes back with
  // `stored: false`.
  record: (answer: NewQuizAnswer) => Promise<RecordedQuizAnswer>
  // The student's answers for one module, in the order they were written.
  // Each row carries its latest retry.
  forStudentModule: (studentId: string, moduleId: string) => Promise<QuizAnswerRow[]>
  // The same across every module, for a read that covers them all.
  forStudent: (studentId: string) => Promise<QuizAnswerRow[]>
  // First answers and retries alike, in the order they were written.
  observationsForStudent: (studentId: string) => Promise<TimedObservation[]>
  // Records a retry of a question whose first answer was wrong. Nothing is
  // written, and `stored` is false, when the question has no wrong first answer,
  // already has a right retry, or this event was recorded before.
  recordRetry: (retry: NewQuizRetry) => Promise<{ stored: boolean }>
}

export function quizObservation(row: { time: string, moduleId: string, questionId: string, correct: boolean }): TimedObservation {
  const { time, moduleId, questionId, correct } = row
  return { kind: 'quiz_answer', time, moduleId, questionId, allPassed: correct }
}

export function byTime<Row extends { time: string }>(rows: readonly Row[]): Row[] {
  return [...rows].sort((left, right) => Date.parse(left.time) - Date.parse(right.time))
}

export function createMemoryQuizAnswerStore(): QuizAnswerStore {
  const rows: QuizAnswerRow[] = []
  const retries: (NewQuizRetry & { time: string })[] = []

  function answerOf(studentId: string, moduleId: string, questionId: string): QuizAnswerRow | undefined {
    return rows.find(row =>
      row.studentId === studentId
      && row.moduleId === moduleId
      && row.questionId === questionId)
  }

  function answersWhere(matches: (row: QuizAnswerRow) => boolean): QuizAnswerRow[] {
    return rows.filter(matches).map((row) => {
      const latest = retries.filter(item => item.studentId === row.studentId && item.moduleId === row.moduleId && item.questionId === row.questionId).at(-1)
      return { ...row, ...(latest ? { retry: { time: latest.time, choice: latest.choice, correct: latest.correct } } : {}) }
    })
  }

  return {
    async forStudent(studentId) {
      return answersWhere(row => row.studentId === studentId)
    },
    async observationsForStudent(studentId) {
      return byTime([...rows, ...retries].filter(row => row.studentId === studentId)).map(quizObservation)
    },
    async recordRetry(retry) {
      const first = answerOf(retry.studentId, retry.moduleId, retry.questionId)
      const same = (item: NewQuizRetry) => item.studentId === retry.studentId && item.moduleId === retry.moduleId && item.questionId === retry.questionId
      if (!first || first.correct
        || retries.some(item => item.studentId === retry.studentId && item.eventId === retry.eventId)
        || retries.some(item => same(item) && item.correct)) return { stored: false }
      // Strictly after the first answer and every earlier retry, so the order is the ledger's.
      const last = Math.max(Date.parse(first.time), ...retries.filter(same).map(item => Date.parse(item.time)))
      retries.push({ ...retry, time: new Date(Math.max(Date.now(), last + 1)).toISOString() })
      return { stored: true }
    },
    async record(answer) {
      const existing = answerOf(answer.studentId, answer.moduleId, answer.questionId)
      if (existing) return { row: { ...existing }, stored: false }
      const row: QuizAnswerRow = {
        time: new Date().toISOString(),
        studentId: answer.studentId,
        moduleId: answer.moduleId,
        questionId: answer.questionId,
        choice: answer.choice,
        correct: answer.correct,
      }
      rows.push(row)
      return { row: { ...row }, stored: true }
    },
    async forStudentModule(studentId, moduleId) {
      return answersWhere(row => row.studentId === studentId && row.moduleId === moduleId)
    },
  }
}
