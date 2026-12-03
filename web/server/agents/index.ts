// The agents component's interface: the Teacher as the course defines it.
// `Agents` is what the turn handler calls. `agentsForTurn` builds them for a turn on the real language
// model; `createAgents` builds them on a language model you supply.
// `proposalSchema` is the one shape a proposal parses against. `roleTable` says which moves
// the Teacher may propose; the VerifyShield rules against it.
// The prompts stay behind this file.
export { moveKey, moveTypes, proposalSchema } from './moves'
export type { AgentMove, Move, MoveType } from './moves'
export type { AnsweredQuizResult, ReadingPassage, SubmissionCheck, TeacherContext } from './contexts'
export { classifyTurn, defaultRetrievalConfig, retrievePassages } from './retrieval'
export type { QueryRewriter, Retrieval, RetrievalConfig } from './retrieval'
export { briefPassageIds, buildPlanningBrief, passageRecord, planningBriefMove } from './planning-brief'
export type { BriefFinding, BriefModule, PlanningBrief, PlanningBriefInput } from './planning-brief'
export type { Agent, Agents } from './agents'
export type { CoLearner, CoLearnerContext } from './co-learner'
export { submissionCheckForResult } from './submission-feedback'
export { createAgents } from './create-agents'
export { agentsForTurn, createConfiguredAgents } from './configured-agents'
export { roleTable } from './role-table'
export type { RoleTable } from './role-table'
