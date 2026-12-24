import { moveKey, type Move, type ResearchResult } from '../agents'
import type { TurnTools } from '../agent-tools'
import { planningBriefMove, type PlanningBrief } from '../co-learner'
import type { LearningPattern } from '../learning-pattern'
import type { DecisionRecord } from '../storage/decision-log'
import { readingSuggestionRuleId, type MistakeAnalysisVerdict, type Proposal, type TurnSnapshot, type Verdict } from '../verify-shield'
import type { ResearchFindings, RetrievalRecord, TurnAgent } from '../../shared/turn'
import type { StudentTurn } from './student-turn'

// What a turn writes to the decision log.

interface DecisionsToRecord {
  turnId: string
  ruled: readonly { proposal: Proposal, verdict: Verdict }[]
  snapshot: TurnSnapshot
  // The Teacher's tools for this turn: their calls go on the Teacher's decisions, and a Teacher whose
  // tool loop ended at the step cap is recorded even though it proposed nothing.
  teacherTools?: TurnTools
  // The pattern and the State version the Teacher saw, kept on each decision for audit.
  learningPattern: LearningPattern
  stateVersion?: string
  // The findings behind a plan the Teacher proposed or revised this turn.
  research?: ResearchFindings
}

export async function recordDecisions(turn: StudentTurn, {
  stateVersion,
  ruled,
  snapshot,
  teacherTools,
  turnId,
  learningPattern,
  research,
}: DecisionsToRecord): Promise<void> {
  const { studentId, placement: { course, module }, environment: { decisions, codeVersion, courseHistoryId } } = turn
  const time = new Date().toISOString()
  // What every decision of the turn shares; each outcome adds only how it ended.
  const decision = (agent: TurnAgent, ending: DecisionEnding, research?: ResearchFindings): DecisionRecord => ({
    time,
    studentId,
    turnId,
    agent,
    ...ending,
    masteries: snapshot.masteries.map(item => ({ ...item })),
    unlockedModuleIds: [...snapshot.unlockedModuleIds],
    verifyShieldOn: snapshot.verifyShieldOn,
    masteryThreshold: course.masteryThreshold,
    ...(agent === 'teacher' && teacherTools ? { toolTrace: teacherTools.trace.map(call => ({ ...call })) } : {}),
    ...(research && research.findings.length > 0 ? { research } : {}),
    ...(codeVersion === undefined && courseHistoryId === undefined
      ? {}
      : { codeVersion: codeVersion ?? null, courseHistoryId: courseHistoryId ?? null }),
    moduleId: module.id,
    learningPattern,
    ...(agent === 'teacher' && stateVersion ? { stateVersion } : {}),
  })
  if (teacherTools?.ended === 'step_cap') {
    // Not a ruling: the Teacher never reached a move, so the VerifyShield had nothing to rule on.
    await decisions.append(decision('teacher', {
      outcome: 'step_cap',
      proposedMove: 'none',
      proposedScope: null,
      verdict: null,
      ruledMove: null,
      ruledScope: null,
      ruleId: null,
      reasonCode: null,
    }))
  }
  for (const { proposal, verdict } of ruled) {
    // A plan or revision carries the findings it was built beside; no other decision does.
    const planMove = proposal.move.type === 'propose_plan' || proposal.move.type === 'revise_plan'
    await decisions.append(decision(verdict.agent, {
      outcome: 'ruled',
      proposedMove: moveKey(proposal.move),
      proposedScope: proposedScope(proposal.move),
      verdict: verdict.decision,
      ruledMove: verdict.move ? moveKey(verdict.move) : null,
      ruledScope: verdict.move ? proposedScope(verdict.move) : null,
      ruleId: verdict.ruleId,
      reasonCode: verdict.reasonCode,
      ruleChecks: verdict.ruleChecks.map(check => ({ ...check })),
    }, planMove ? research : undefined))
  }
}

// The part of a decision that says how it ended.
type DecisionEnding = Pick<DecisionRecord, 'outcome' | 'proposedMove' | 'proposedScope' | 'verdict' | 'ruledMove' | 'ruledScope' | 'ruleId' | 'reasonCode' | 'ruleChecks'>

// The part of a decision that is the same whether it ruled on an analysis, wrote
// the Planning brief, or recorded the Teacher's research.
function turnFields(turn: StudentTurn, agent: 'teacher' | 'co_learner', turnId: string, learningPattern: LearningPattern) {
  const { studentId, placement, standing, environment, model } = turn
  return {
    time: new Date().toISOString(),
    studentId,
    turnId,
    agent,
    proposedScope: placement.module.id,
    toolTrace: [],
    masteries: standing.masteries.map(item => ({ ...item })),
    unlockedModuleIds: [...standing.unlockedModuleIds],
    verifyShieldOn: model.verifyShieldOn,
    masteryThreshold: placement.course.masteryThreshold,
    ...(environment.codeVersion === undefined && environment.courseHistoryId === undefined
      ? {}
      : { codeVersion: environment.codeVersion ?? null, courseHistoryId: environment.courseHistoryId ?? null }),
    moduleId: placement.module.id,
    learningPattern,
  }
}

// The brief as a Co-learner decision of its own, written before the Teacher is
// asked for a plan or a revision. Only staff read it.
export async function recordPlanningBrief(turn: StudentTurn, turnId: string, brief: PlanningBrief, pattern: LearningPattern): Promise<void> {
  const { placement, environment } = turn
  await environment.decisions.append({
    ...turnFields(turn, 'co_learner', turnId, pattern),
    outcome: 'ruled',
    proposedMove: planningBriefMove,
    verdict: 'allow',
    ruledMove: planningBriefMove,
    ruledScope: placement.module.id,
    ruleId: 'planning_brief_records',
    reasonCode: 'BRIEF_FROM_RECORDS',
    ruleChecks: [{ ruleId: 'planning_brief_records', passed: true, reasonCode: 'BRIEF_FROM_RECORDS' }],
    brief,
  })
}

// The VerifyShield's check on one Co-learner analysis, as a decision of its own: the proposal is the
// analysis, and the rule checks are the analysis check's. It calls no tools, and the check runs
// whether or not the move check is switched on, which the decision records as it stood.
export function coLearnerDecisionRecorder(turn: StudentTurn, turnId: string, learningPattern: LearningPattern): (verdict: MistakeAnalysisVerdict) => Promise<void> {
  const { placement, environment } = turn
  return async (verdict) => {
    const deciding = verdict.checks.at(-1)
    await environment.decisions.append({
      ...turnFields(turn, 'co_learner', turnId, learningPattern),
      outcome: 'ruled',
      proposedMove: coLearnerProposal,
      verdict: verdict.decision,
      ruledMove: verdict.decision === 'block' ? null : coLearnerProposal,
      ruledScope: verdict.decision === 'block' ? null : placement.module.id,
      ruleId: deciding?.ruleId ?? 'analysis_evidence',
      reasonCode: deciding?.reasonCode ?? 'evidence_mismatch',
      ruleChecks: verdict.checks.map(check => ({ ...check })),
    })
  }
}

// The Teacher researches only for an answer or an explanation about the
// module the student is on, which is unlocked. A locked-module or out-of-course
// question has been redirected before this, and a greeting, a progress question
// or an idle check-in is answered directly.
// A turn's research: what it read, and whether the search failed part way. A
// failed search hands nothing on.
export type TurnResearch = ResearchResult & { searchFailed?: true }

// Every retrieval is the Teacher's decision. It writes no evidence and changes no mastery.
export async function recordRetrieval(turn: StudentTurn, turnId: string, learningPattern: LearningPattern, retrieval: TurnResearch, suggestion: RetrievalRecord['suggestion'], stateVersion: string | undefined): Promise<void> {
  const { placement, environment } = turn
  const record: RetrievalRecord = {
    ...(retrieval.adaptive ? { adaptive: retrieval.adaptive } : {}),
    classification: retrieval.classification,
    rounds: retrieval.rounds.map(round => ({ query: round.query, passages: round.passages.map(passage => ({ ...passage })) })),
    handed: retrieval.passages.map(passage => passage.id),
    suggestion,
  }
  if (retrieval.searchFailed) {
    // Not a ruling: there was nothing to rule on.
    await environment.decisions.append({
      ...turnFields(turn, 'teacher', turnId, learningPattern),
      ...(stateVersion ? { stateVersion } : {}),
      outcome: 'search_failed',
      proposedMove: retrievalProposal,
      verdict: null,
      ruledMove: null,
      ruledScope: null,
      ruleId: null,
      reasonCode: 'SEARCH_FAILED',
      retrieval: { ...record, handed: [], suggestion: null },
    })
    return
  }
  const blocked = suggestion?.verdict === 'block'
  const reasonCode = suggestion?.reasonCode ?? (retrieval.passages.length ? 'NO_SUGGESTION' : 'NO_PASSAGE_ABOVE_THRESHOLD')
  await environment.decisions.append({
    ...turnFields(turn, 'teacher', turnId, learningPattern),
    ...(stateVersion ? { stateVersion } : {}),
    outcome: 'ruled',
    proposedMove: retrievalProposal,
    verdict: blocked ? 'block' : 'allow',
    ruledMove: blocked ? null : retrievalProposal,
    ruledScope: blocked ? null : placement.module.id,
    ruleId: readingSuggestionRuleId,
    reasonCode,
    ruleChecks: [{ ruleId: readingSuggestionRuleId, passed: !blocked, reasonCode }],
    retrieval: record,
  })
}

const retrievalProposal = 'retrieve_passages'

// What a Co-learner decision names as its proposal.
const coLearnerProposal = 'mistake_analysis'

export function proposedScope(move: Move): string | null {
  return 'scope' in move ? move.scope : null
}
