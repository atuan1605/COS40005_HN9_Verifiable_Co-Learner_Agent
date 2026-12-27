import type { Campus } from './campus'
import type { CoLearnerRunOverview } from './co-learner-run-log'
import type { ModelMode, ModelSettingsView } from './model-settings'
import type { StaffAccessEntry } from './staff-review'
import type { TeacherRunOverview } from './teacher-run-log'
import type { SwitchableRuleId, HintStep, VerifyShieldRuleSettings } from './verify-shield-rules'
import type { DecisionAgent, DecisionVerdict, ResearchFindings, RetrievalRecord, RuleCheck, ToolCallRecord } from './turn'

// What the administrator's pages send to and read from `/api/admin/*`: one request and one
// response per area, so a page pays only for what it shows.

// ---- /api/admin/settings

// The model settings form. A blank API key keeps the key already in effect.
export interface ModelSettingsForm {
  provider: string
  apiKey?: string
  baseUrl?: string
  modelName?: string
  mode?: ModelMode
  teacherModelName?: string
  coLearnerModelName?: string
  interviewerModelName?: string
  assistantModelName?: string
}

export type AdminSettingsRequest =
  | { event: 'read' }
  | ({ event: 'save' } & ModelSettingsForm)
  | { event: 'verifyShield' | 'asyncCoLearner', enabled: boolean }

export interface AdminSettings {
  model: ModelSettingsView
  verifyShieldOn: boolean
  // The Asynchronous Co-learner switch (ADR 0025).
  asyncCoLearnerOn: boolean
}

// ---- /api/admin/verify-shield-rules

export type AdminVerifyShieldRulesRequest =
  | { event: 'read' | 'reset' }
  | { event: 'rule', ruleId: SwitchableRuleId, enabled: boolean }
  | { event: 'hintStep', hintStep: HintStep }

export type AdminVerifyShieldRules = VerifyShieldRuleSettings

// ---- /api/admin/decisions

export interface AdminDecisionsRequest {
  verdict?: DecisionVerdict | ''
  // An account ID or a Student number.
  studentId?: string
}

// A decision as the administrator reads it: the logged row, with its student's Student number
// looked up at read time. The log itself never holds the number, so its rows and hash chain stay
// as they were.
export interface AdminDecision {
  time: string
  studentId: string
  // The student's Student number, looked up when the log is read; null once the student is deleted.
  // Absent when the student directory could not be read, so the number is unknown.
  studentNumber?: string | null
  turnId: string
  agent: DecisionAgent
  proposedMove: string
  proposedScope: string | null
  // 'ruled' when the VerifyShield ruled on a move; 'step_cap' when the Teacher reached its step cap
  // first, which carries no verdict, rule or reason; 'search_failed' when the Teacher's passage
  // search failed, which carries no verdict or rule and hands nothing on.
  outcome: 'ruled' | 'step_cap' | 'search_failed'
  verdict: DecisionVerdict | null
  ruledMove: string | null
  ruledScope: string | null
  ruleId: string | null
  reasonCode: string | null
  masteries: readonly { moduleId: string, mastery: number }[]
  unlockedModuleIds: readonly string[]
  verifyShieldOn: boolean
  masteryThreshold: number
  // Absent on a decision recorded before rule checks were kept.
  ruleChecks?: readonly RuleCheck[]
  // The tools the agent called before its move. Absent on a decision recorded before tool
  // calls were kept.
  toolTrace?: readonly ToolCallRecord[]
  // The commit the server was running, and the course history entry in force.
  // Absent on a decision recorded before they were kept.
  codeVersion?: string | null
  courseHistoryId?: number | null
  // The Planning brief a Co-learner decision wrote. Absent on every other decision.
  brief?: {
    findings: readonly { id: string, record: string, moduleId: string, text: string }[]
    records: readonly string[]
  }
  // What a Teacher retrieval read and handed on. Absent on every other decision.
  retrieval?: RetrievalRecord
  // The findings a Teacher plan or revision was built beside. Absent when the plan had no
  // passage behind it and on every other decision.
  research?: ResearchFindings
}

// Verified, or the first decision that no longer matches its hash or the one before it. `edited`:
// its own content changed. `unlinked`: the decision before it was deleted or rewritten. `decision`
// is null when that row could not be read back.
export interface AdminChainBreak {
  firstBrokenId: number
  reason: 'edited' | 'unlinked'
  previousId: number | null
}

export type AdminChain =
  | { status: 'verified' }
  | ({ status: 'broken', decision: AdminDecision | null } & AdminChainBreak)

export interface AdminDecisions {
  decisions: AdminDecision[]
  // Why the student filter found nothing, when it named a Student number nobody has; otherwise null.
  decisionFilterMessage: string | null
  chain: AdminChain
}

// ---- /api/admin/students

export type AdminStudentsRequest =
  | { event: 'read' }
  | { event: 'studentNumber', studentId: string, studentNumber: string }
  | { event: 'campus', studentId: string, campus: Campus }
  | { event: 'deleteStudent', studentId: string }

export interface AdminStudent {
  id: string
  displayName: string
  studentNumber: string
  email: string
  campus: Campus | null
}

export interface AdminStudents {
  students: AdminStudent[]
}

// ---- /api/admin/staff-access

export interface AdminStaffAccess {
  // The newest staff openings of a student's records (ADR 0009).
  staffAccess: StaffAccessEntry[]
}

// ---- /api/admin/agent-runs

export interface AdminAgentRuns {
  // The newest runs of each agent, and their totals.
  teacherRuns: TeacherRunOverview
  coLearnerRuns: CoLearnerRunOverview
  // The Interviewer keeps no run rows: only its totals.
  interviewer: { totals: { allTime: InterviewUsageTotals, lastThirtyDays: InterviewUsageTotals } }
  // The Assistant keeps counts per day. Null when they could not be read.
  assistant: { totals: { allTime: AssistantUsageTotals, lastThirtyDays: AssistantUsageTotals } } | null
}

export interface AssistantUsageTotals {
  calls: number
  failures: number
  inputTokens: number
  outputTokens: number
}

export interface InterviewUsageTotals {
  interviews: number
  inputTokens: number
  outputTokens: number
}

// ---- /api/admin/learning-event-queue

export interface AdminLearningEventQueueRequest {
  // `redrive` sends the dead-letter events back to be processed again.
  event: 'read' | 'redrive'
}

export interface LearningEventQueueStats {
  depth: number
  // Seconds the oldest waiting event has waited, or null when the queue reports none.
  oldestAgeSeconds: number | null
  deadLetters: number
}

export interface AdminLearningEventQueue {
  // Null when no queue is configured or it could not be read; the message says which.
  learningEventQueue: LearningEventQueueStats | null
  learningEventQueueMessage: string | null
}
