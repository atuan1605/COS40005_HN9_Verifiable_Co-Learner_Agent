import type { MistakeAnalysis } from '../../shared/mistake-analysis'
import { analyseEvidence, analyseMessage, type AnalysisDependencies, type AnalysisRequest, type ChatAnalysis, type EvidenceAnalysis } from './analyse'
import type { CoLearnerScope } from './scope'

// The Co-learner's two analysis operations. The Planning brief is a pure
// operation of the same component, exported from its index.
export interface CoLearner {
  // This turn's analysis of a failed Submission, a failed Run or a wrong Quiz answer.
  analyseEvidence: (scope: CoLearnerScope, evidence: EvidenceAnalysis, request: AnalysisRequest) => Promise<MistakeAnalysis | null>
  // The background analysis of a chat message, run after the reply.
  analyseMessage: (scope: CoLearnerScope, message: ChatAnalysis, request: AnalysisRequest) => Promise<MistakeAnalysis | null>
}

export function createCoLearner(deps: AnalysisDependencies): CoLearner {
  return {
    analyseEvidence: (scope, evidence, request) => analyseEvidence(deps, scope, evidence, request),
    analyseMessage: (scope, message, request) => analyseMessage(deps, scope, message, request),
  }
}
