// The VerifyShield component's interface. Code outside this folder imports from here only,
// so the files behind it can move without touching the turn handler, the routes or the admin handler.
export { decide } from './decide'
export { checkReadingSuggestion, readingSuggestionRuleId } from './check-reading-suggestion'
export { ruleResponsePackage } from './rule-response-package'
export { solutionDisclosureRuleId } from './check-solution-disclosure'
export type { QuizOption } from './check-solution-disclosure'
export type { ResponsePackage, ResponsePackageGate, ResponsePackageVerdict } from './rule-response-package'
export { analysisRuleIds, checkMistakeAnalysis } from './check-mistake-analysis'
export type { DiagnosticActivity, DiagnosticMessage, MistakeAnalysisVerdict } from './check-mistake-analysis'
export type {
  CourseModule,
  CourseScope,
  ModuleMastery,
  PlanTargets,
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
