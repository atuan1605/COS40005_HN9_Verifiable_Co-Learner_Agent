// The Interviewer component's interface (ADR 0027): the agent that asks an Interview's questions
// and afterwards writes its analysis. It keeps nothing and reads no store: the caller passes the
// course, the student's work and the turns, and records the rulings and tokens it returns.
// Nothing it returns has skipped the VerifyShield's checks. The prompts stay behind this file.
export { createInterviewer } from './interviewer'
export type {
  AnalysisInput,
  AskedQuestion,
  Interviewer,
  InterviewRuling,
  QuestionInput,
  WrittenAnalysis,
} from './interviewer'
export { createConfiguredInterviewer } from './configured-interviewer'
