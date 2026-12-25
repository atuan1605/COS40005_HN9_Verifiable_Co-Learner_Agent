import type { InterviewAnalysis, InterviewEndReason, InterviewLog, InterviewTurn } from '../../shared/interview'

// The Interviews of one course (ADR 0027). Times are ISO strings from the caller's clock except
// where the database decides, which is the start.

export interface InterviewLock {
  studentId: string
  // The end of the Start window. Null when locked.
  startBy: string | null
}

// A turn as it is kept, with the module it asked about and whether it was closed at the time.
export interface StoredInterviewTurn extends InterviewTurn {
  moduleId: string
  notYetStudied: boolean
}

export type StoredAnalysisStatus = 'none' | 'pending' | 'ready' | 'failed'

export interface StoredInterview extends Omit<InterviewLog, 'turns'> {
  studentId: string
  turns: StoredInterviewTurn[]
  analysisStatus: StoredAnalysisStatus
  analysis: InterviewAnalysis | null
}

export type NewInterviewQuestion = Pick<StoredInterviewTurn, 'number' | 'question' | 'askedAt' | 'moduleId' | 'notYetStudied'>

export interface InterviewStore {
  questionCount: () => Promise<number>
  setQuestionCount: (count: number) => Promise<void>

  // A student with no row is locked.
  locks: (studentIds: readonly string[]) => Promise<InterviewLock[]>
  // Skips a student with an Interview in progress.
  unlock: (studentIds: readonly string[], startBy: string) => Promise<void>
  // Clears the Start window only; ending an open Interview is `end`.
  lock: (studentIds: readonly string[]) => Promise<void>

  // Atomic: starts one Interview when the student is unlocked, within the window and has none in
  // progress, and uses the unlock up. Returns the one in progress if there is one, and null when
  // the student may not start.
  start: (studentId: string) => Promise<StoredInterview | null>
  // Every Interview of these students, newest first.
  forStudents: (studentIds: readonly string[]) => Promise<StoredInterview[]>
  read: (interviewId: string) => Promise<StoredInterview | null>
  // When the student's open Interview last heard from them, its start or latest answer; null with
  // none open. The turn's one light read.
  openSince: (studentId: string) => Promise<string | null>

  // Each keeps what is already stored and changes nothing on an ended Interview, so a repeated
  // request is harmless. They return the Interview as it stands.
  addQuestion: (interviewId: string, question: NewInterviewQuestion) => Promise<StoredInterview>
  answer: (interviewId: string, number: number, answer: { text: string, at: string, pasted: boolean }) => Promise<StoredInterview>
  // `pending` when at least one question was answered, else `none`.
  end: (interviewId: string, reason: InterviewEndReason, at: string) => Promise<StoredInterview>

  // True for exactly one caller: moves `pending` or `failed` to being worked on, or takes over
  // work begun more than five minutes ago. It still reads as `pending` meanwhile.
  claimAnalysis: (interviewId: string) => Promise<boolean>
  // Null records a failure.
  saveAnalysis: (interviewId: string, analysis: InterviewAnalysis | null) => Promise<void>

  // Adds the tokens of one model call to the Interview's total.
  addUsage: (interviewId: string, tokens: { input: number | null, output: number | null }) => Promise<void>
}
