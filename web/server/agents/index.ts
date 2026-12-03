// The agents component's interface: the Teacher as the course defines it.
// `Agents` is what the turn handler calls. `agentsForTurn` builds them for a turn on the real language
// model; `createAgents` builds them on a language model you supply.
// `proposalSchema` is the one shape a proposal parses against. `roleTable` says which moves
// the Teacher may propose; the VerifyShield rules against it.
// The prompts stay behind this file. The Co-learner is a component of its own.
export { asData, dataRule } from './student-data'
export { moveKey, moveTypes, proposalSchema } from './moves'
export type { AgentMove, Move, MoveType } from './moves'
export type { AnsweredQuizResult, ReadingPassage, SubmissionCheck, TeacherContext } from './contexts'
export { defaultResearchConfig, researchDecision, researchFindingsFor, researchOperation, ResearchSearchFailed } from './research'
export { researchAssessmentSchema } from './adaptive-research'
export { researchAssessmentInstructions, researchAssessmentPrompt } from './research-prompts'
export type { AdaptiveResearchOptions, AdaptiveResearchTrace, ResearchAssessment, ResearchAssessmentInput, ResearchAssessor, ResearchLearningSummary, ResearchLimits, ResearchModuleContent, ResearchStopReason } from './adaptive-research'
export type { QueryRewriter, ResearchConfig, ResearchPassage, ResearchResult } from './research'
export type { Agent, Agents } from './agents'
export { submissionCheckForResult } from './submission-feedback'
export { createAgents } from './create-agents'
export { agentsAndCoLearnerForTurn, agentsForTurn, createConfiguredAgents, createConfiguredCoLearner } from './configured-agents'
export { roleTable } from './role-table'
export type { RoleTable } from './role-table'
