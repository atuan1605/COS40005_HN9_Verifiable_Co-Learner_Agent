// The Co-learner component's interface. Code outside this folder imports from here only.
// Five operations: build the Learning context for a turn, analyse this turn's evidence, analyse a
// chat message after the reply, build the Planning brief, and read mastery. Each takes the turn scope the server
// binds; no model chooses it.
// The prompts, the bounded model call, the analysis check, the run log and the decision stay
// behind this file, so the Co-learner can be driven with no Teacher and no turn handler.
export { createCoLearner } from './co-learner'
export type { CoLearner } from './co-learner'
export { learningContext, learningContextWithRecords } from './learning-context'
export type { LearningContext, LearningContextInput, RecurringMistake, RecurringMistakeStanding } from './learning-context'
export type {
  ActivityAnalysis,
  AnalysisDependencies,
  AnalysisRequest,
  ChatAnalysis,
  EvidenceAnalysis,
} from './analyse'
export { analysisRequest } from './analysis-request'
export type { AnalysisModel, CoLearnerContext } from './analysis-request'
export {
  buildPlanningBrief,
  planningBriefMove,
} from './planning-brief'
export type { BriefModule, PlanningBrief, PlanningBriefInput } from './planning-brief'
export type { CoLearnerScope } from './scope'
export { readMastery } from './read-mastery'
export { checkInReport, recordedSign, supportSign } from './support-sign'
export type { RecordedSign, SupportSign } from './support-sign'
export type { MasteryRead, MasteryReadInput } from './read-mastery'
export { createMemoryEventQueue, learningEventSchemaVersion, parseLearningEvent } from './learning-event'
export type { EventQueue, LearningEvent } from './learning-event'
export { createSqsEventQueue } from './sqs-event-queue'
