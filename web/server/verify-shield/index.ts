// The VerifyShield component's interface. Code outside this folder imports from here only,
// so the files behind it can move without touching the turn handler, the routes or the admin handler.
export { decide } from './decide'
export { checkReadingSuggestion, readingSuggestionRuleId } from './check-reading-suggestion'
export { checkInterviewQuestion, interviewQuestionRuleIds, interviewQuestionSchema } from './check-interview-question'
export type { InterviewQuestion, InterviewQuestionScope, InterviewQuestionVerdict } from './check-interview-question'
export { checkInterviewAnalysis, interviewAnalysisRuleIds, interviewAnalysisSchema } from './check-interview-analysis'
export type { InterviewAnalysisScope, InterviewAnalysisVerdict } from './check-interview-analysis'
export { ruleResponsePackage } from './rule-response-package'
export type { QuizOption } from './check-solution-disclosure'
export type { ResponsePackage, ResponsePackageGate, ResponsePackageVerdict } from './rule-response-package'
export { checkMistakeAnalysis } from './check-mistake-analysis'
export type { DiagnosticActivity, DiagnosticMessage, MistakeAnalysisVerdict } from './check-mistake-analysis'
export type {
  CourseModule,
  CourseScope,
  ModuleMastery,
  Proposal,
  RuleCheck,
  TurnSnapshot,
  Verdict,
} from './decide'
export {
  createMemoryVerifyShieldStore,
  verifyShieldEnabled,
  verifyShieldForTurn,
} from './verify-shield-store'
export type { VerifyShieldStore } from './verify-shield-store'
export { createMemoryVerifyShieldRuleStore, ruleSettingsForTurn } from './rule-settings-store'
export type { VerifyShieldRuleStore } from './rule-settings-store'
