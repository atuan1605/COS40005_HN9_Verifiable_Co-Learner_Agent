import type { DecisionAgent, DecisionVerdict, ResearchFindings, RetrievalRecord, RuleCheck, ToolCallRecord } from '../../shared/turn'
import type { PlanningBrief } from '../co-learner'
import type { LearningPattern } from '../learning-pattern'

export interface DecisionMastery {
  moduleId: string
  mastery: number
}

// How a decision ended: the VerifyShield ruled on a proposed move, the agent reached its step
// cap before proposing one, or a Teacher's passage search failed. Only the first is a ruling.
export type DecisionOutcome = 'ruled' | 'step_cap' | 'search_failed'

export interface DecisionRecord {
  time: string
  studentId: string
  turnId: string
  agent: DecisionAgent
  proposedMove: string
  proposedScope: string | null
  outcome: DecisionOutcome
  // The VerifyShield's ruling: null, with no rule, when the outcome is not `ruled`. A step cap
  // has no reason code; a failed search has SEARCH_FAILED.
  // `trim` is only a Co-learner analysis's.
  verdict: DecisionVerdict | null
  ruledMove: string | null
  ruledScope: string | null
  ruleId: string | null
  reasonCode: string | null
  masteries: readonly DecisionMastery[]
  unlockedModuleIds: readonly string[]
  verifyShieldOn: boolean
  masteryThreshold: number
  // The ordered rule checks behind the verdict, ending with the deciding one.
  // Empty when the VerifyShield was off; absent on a record from before they were recorded.
  ruleChecks?: readonly RuleCheck[]
  // The tools the agent called before this move, in order. Absent on a record from before tool
  // calls were recorded.
  toolTrace?: readonly ToolCallRecord[]
  // The commit the server was running, and the course history entry in force.
  // Absent on a decision recorded before they were kept.
  codeVersion?: string | null
  courseHistoryId?: number | null
  // The Learning context fingerprint the Teacher saw. Absent on older rows.
  stateVersion?: string
  // The module the decision's turn was placed on. Absent on a row from before it was recorded.
  moduleId?: string
  // The learning pattern the Teacher saw this turn, a snapshot for audit. Absent
  // on a row from before it was recorded.
  learningPattern?: LearningPattern
  // The Planning brief a Co-learner decision wrote before a plan or a revision.
  // Absent on every other decision.
  brief?: PlanningBrief
  // What a Teacher retrieval read and handed on. Absent on every other decision.
  retrieval?: RetrievalRecord
  // The research a Teacher plan or revision decision was built beside. Absent
  // when the plan had no passage behind it and on every other decision.
  research?: ResearchFindings
}

export interface DecisionQuery {
  verdict?: NonNullable<DecisionRecord['verdict']>
  studentId?: string
  // Leaves out the Interviewer's decisions, for what the Teacher and the Co-learner read about a
  // student: an Interview must neither reach them nor crowd out theirs (ADR 0027).
  teachingOnly?: boolean
  // Every matching decision rather than the newest hundred. Only a read for one student should ask.
  all?: boolean
}

// What the administrator sees of the hash chain: verified, or the first decision that no longer
// matches its own hash or the decision before it, so they can find what changed. The hashes
// themselves stay in the database. `decision` is null if that row cannot be read back.
export type DecisionChain =
  | { status: 'verified' }
  | ({ status: 'broken', firstBrokenId: number, decision: DecisionRecord | null } & ChainBreak)

// Why the first broken decision failed. `edited`: its link to the decision before it holds, so its
// own content changed. `unlinked`: that link no longer matches, so the decision before it was
// deleted or rewritten. `previousId` is the decision now stored before it, if any.
export interface ChainBreak {
  reason: 'edited' | 'unlinked'
  previousId: number | null
}

export function explainChainBreak(
  firstBrokenId: number,
  previousHash: string | null,
  previous: { id: number, contentHash: string | null } | null,
): ChainBreak {
  const expected = previous ? previous.contentHash : 'genesis'
  return { reason: previousHash === expected ? 'edited' : 'unlinked', previousId: previous?.id ?? null }
}

export interface DecisionLogStore {
  append(record: DecisionRecord): Promise<void>
  list(query?: DecisionQuery): Promise<DecisionRecord[]>
  // Verified when every stored decision still matches its own hash and the decision before it.
  chain(): Promise<DecisionChain>
}

export function createMemoryDecisionLogStore(): DecisionLogStore {
  const records: DecisionRecord[] = []

  return {
    async append(record) {
      records.push(copyDecision(record))
    },
    async list(query: DecisionQuery = {}) {
      return records
        .map((record, index) => ({ record, index }))
        .filter((item) => {
          if (query.verdict && item.record.verdict !== query.verdict) return false
          if (query.studentId && item.record.studentId !== query.studentId) return false
          if (query.teachingOnly && item.record.agent === 'interviewer') return false
          return true
        })
        .sort((left, right) => {
          if (left.record.time !== right.record.time) return left.record.time < right.record.time ? 1 : -1
          return right.index - left.index
        })
        .slice(0, query.all ? undefined : 100)
        .map(item => copyDecision(item.record))
    },
    // The in-memory log has no edit, so its chain is intact. The database is what an edit can break.
    async chain() {
      return { status: 'verified' as const }
    },
  }
}

function copyDecision(record: DecisionRecord): DecisionRecord {
  const { ruleChecks, toolTrace, learningPattern, brief, retrieval, ...rest } = record
  return {
    ...rest,
    ...(toolTrace ? { toolTrace: toolTrace.map(call => ({ ...call })) } : {}),
    masteries: record.masteries.map(item => ({ ...item })),
    unlockedModuleIds: [...record.unlockedModuleIds],
    ...(ruleChecks ? { ruleChecks: ruleChecks.map(check => ({ ...check })) } : {}),
    ...(learningPattern ? { learningPattern: copyPattern(learningPattern) } : {}),
    ...(brief ? { brief: copyBrief(brief) } : {}),
    ...(retrieval ? { retrieval: structuredClone(retrieval) } : {}),
  }
}

function copyBrief(brief: PlanningBrief): PlanningBrief {
  return {
    findings: brief.findings.map(finding => ({ ...finding })),
    records: [...brief.records],
  }
}

function copyPattern(pattern: LearningPattern): LearningPattern {
  return {
    weakSpots: pattern.weakSpots.map(spot => ({ ...spot, targets: spot.targets.map(target => ({ ...target })) })),
    recurringErrors: pattern.recurringErrors.map(error => ({ ...error })),
    exerciseAttempts: pattern.exerciseAttempts.map(attempts => ({ ...attempts })),
    hintRungs: pattern.hintRungs.map(rungs => ({ moduleId: rungs.moduleId, rungs: [...rungs.rungs] })),
    materialsSeconds: pattern.materialsSeconds.map(seconds => ({ ...seconds })),
  }
}
