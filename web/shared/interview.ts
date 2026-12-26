// InterOn: what the pages and the server say to each other about Interviews (Spec 11, ADR 0027).
// "Interview", "Interview lock", "Start window", "Interview log" and "Interview analysis" are
// defined in CONTEXT.md.

// How many questions an Interview asks, set by the lecturer for the course.
export const interviewQuestions = { min: 3, max: 15, default: 5 } as const
// The Start window in whole minutes, given with each unlock.
export const interviewStartMinutes = { min: 1, max: 1440, default: 15 } as const
// An Interview with no answer for this long ends when it is next read.
export const interviewAbandonedHours = 24
export const interviewAnswerLimit = 4000
// What the server and the pages say when the Teacher is asked for something during an Interview.
export const teacherPausedReason = 'The Teacher agent is paused until your interview ends.'

// Worked out when read, never stored. `missed`: the Start window passed with no Interview started.
export type InterviewState = 'locked' | 'unlocked' | 'in_progress' | 'missed'

export type InterviewEndReason = 'completed' | 'ended_by_student' | 'locked_by_lecturer' | 'abandoned'

export interface InterviewTurn {
  // One-based.
  number: number
  question: string
  askedAt: string
  // Null until the student answers. The time taken is answeredAt - askedAt.
  answer: string | null
  answeredAt: string | null
  // Whether any of the answer was pasted: a fact for a person to read, never a verdict.
  pasted: boolean
}

export interface InterviewLog {
  id: string
  // The number the Interview started with; a later change to the course does not reach it.
  questionCount: number
  startedAt: string
  endedAt: string | null
  endReason: InterviewEndReason | null
  turns: InterviewTurn[]
}

// The student: POST /api/interview answers every action with the whole view.
export type InterviewRequest =
  | { action: 'read' }
  | { action: 'start' }
  | { action: 'answer', interviewId: string, number: number, answer: string, pasted: boolean }
  | { action: 'end', interviewId: string }

export interface StudentInterviewView {
  state: InterviewState
  // The server's clock, so a countdown does not depend on the browser's.
  now: string
  // When the Start window closes; null unless unlocked.
  startBy: string | null
  // What an Interview started now would ask.
  questionCount: number
  // The one in progress. Its last turn is the question to answer.
  current: InterviewLog | null
  // Ended ones, newest first. It never says that an analysis exists.
  past: InterviewLog[]
}

// The lecturer: GET /api/lecturer/interviews reads, POST changes and answers with the same view.
export type LecturerInterviewRequest =
  | { action: 'unlock', studentNumbers: string[] | 'all', minutes: number }
  | { action: 'lock', studentNumbers: string[] | 'all' }
  | { action: 'set_question_count', questionCount: number }

export interface LecturerInterviewStudent {
  studentNumber: string
  state: InterviewState
  startBy: string | null
  // How many Interviews have ended, and when the last one did.
  finished: number
  lastEndedAt: string | null
}

export interface LecturerInterviewView {
  now: string
  questionCount: number
  students: LecturerInterviewStudent[]
}

// A statement of the analysis rests on an answer, quoted word for word.
export interface InterviewQuote {
  // The number of the turn quoted.
  number: number
  text: string
}

export interface InterviewAnalysis {
  summary: string
  topics: {
    moduleId: string
    moduleName: string
    // The module was closed to the student when they were asked about it.
    notYetStudied: boolean
    explained: string
    quotes: InterviewQuote[]
  }[]
  // What the student misunderstood or left vague.
  unclear: { point: string, quotes: InterviewQuote[] }[]
  // What the lecturer may want to ask in person.
  followUps: string[]
}

export type InterviewAnalysisStatus =
  // `none`: the Interview is in progress, or ended with no answer to analyse.
  | { status: 'none' | 'pending' | 'failed' }
  | { status: 'ready', analysis: InterviewAnalysis }

// Staff: GET /api/staff/interviews?studentNumber=…, newest first.
export interface StaffInterview extends InterviewLog {
  // Absent for a reader who does not own the course, so an administrator never receives it.
  analysis?: InterviewAnalysisStatus
}

export interface StaffInterviews {
  student: { displayName: string, studentNumber: string }
  interviews: StaffInterview[]
}

// POST /api/staff/interviews asks for a failed analysis again and answers with StaffInterviews.
// Only the owning lecturer may.
export interface InterviewAnalysisRetry {
  studentNumber: string
  interviewId: string
}
