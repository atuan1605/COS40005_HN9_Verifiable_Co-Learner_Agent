import type { DecisionVerdict } from './turn'

// How one Teacher run ended: it replied (`ok`), proposed nothing or had its move blocked and said
// nothing of its own (`quiet`), reached its tool step cap (`step_cap`), or the model call failed or
// returned no words (`failed`), or the VerifyShield blocked its Response package and the fixed
// could-not-answer message went out instead (`blocked`).
export type TeacherRunOutcome = 'ok' | 'quiet' | 'step_cap' | 'failed' | 'blocked'

// A proposing turn (propose and render), or the plan asked for when a module opens.
export type TeacherRunPhase = 'turn' | 'plan'

// One Teacher run as the administrator's Agents page lists it: what it cost and how it ended. It
// names no student and holds no prompt, reply or code.
export interface TeacherRunLogEntry {
  turnId: string
  courseId: string
  phase: TeacherRunPhase
  moduleId: string
  moduleName: string
  startedAt: string
  modelMs: number
  tokens: { input: number | null, output: number | null }
  outcome: TeacherRunOutcome
  verdict: DecisionVerdict | null
}

// What a span of Teacher runs cost and how many failed. A token count the provider did not report
// adds nothing.
export interface TeacherRunTotals {
  runs: number
  failed: number
  stepCap: number
  inputTokens: number
  outputTokens: number
}

export interface TeacherRunOverview {
  // The newest runs, newest first.
  runs: TeacherRunLogEntry[]
  // Over every run stored, and over the 30 days before the call.
  totals: { allTime: TeacherRunTotals, lastThirtyDays: TeacherRunTotals }
}
