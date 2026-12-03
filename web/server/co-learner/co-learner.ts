import type { MistakeAnalysis } from '../../shared/mistake-analysis'
import { analyseEvidence, analyseMessage, type AnalysisDependencies, type AnalysisRequest, type ChatAnalysis, type EvidenceAnalysis } from './analyse'
import { learningContext, type LearningContext, type LearningContextInput } from './learning-context'
import type { CoLearnerScope } from './scope'
import { readMastery, type MasteryRead, type MasteryReadInput } from './read-mastery'

// The Co-learner's analysis operations and the Learning context. The Planning brief is a pure
// operation of the same component, exported from its index.
export interface CoLearner {
  // This turn's analysis of a failed Submission, a failed Run or a wrong Quiz answer.
  analyseEvidence: (scope: CoLearnerScope, evidence: EvidenceAnalysis, request: AnalysisRequest) => Promise<MistakeAnalysis | null>
  // The background analysis of a chat message, run after the reply.
  analyseMessage: (scope: CoLearnerScope, message: ChatAnalysis, request: AnalysisRequest) => Promise<MistakeAnalysis | null>
  // What the Teacher is told about the student for this turn, version 1.
  learningContext: (scope: CoLearnerScope, input: LearningContextInput) => Promise<LearningContext>
  // The turn student's mastery snapshot, read-only, for the Teacher's mastery tool.
  readMastery: (scope: CoLearnerScope, input: MasteryReadInput) => Promise<MasteryRead>
}

export function createCoLearner(deps: AnalysisDependencies): CoLearner {
  return {
    analyseEvidence: (scope, evidence, request) => analyseEvidence(deps, scope, evidence, request),
    analyseMessage: (scope, message, request) => analyseMessage(deps, scope, message, request),
    learningContext: (scope, input) => learningContext(scope, input),
    readMastery,
  }
}
