import { createClient } from '@supabase/supabase-js'
import { explainChainBreak, type DecisionChain, type DecisionLogStore, type DecisionMastery, type DecisionQuery, type DecisionRecord } from './decision-log'
import type { PlanningBrief } from '../co-learner'
import type { LearningPattern } from '../learning-pattern'
import type { ResearchFindings, RetrievalRecord, RuleCheck, ToolCallRecord } from '../../shared/turn'

const studentIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Every column the administrator's view of a decision reads, for the list and for a broken row alike.
const decisionColumns = 'recorded_at, student_id, turn_id, agent, proposed_move, proposed_scope, outcome, verdict, ruled_move, ruled_scope, rule_id, reason_code, masteries, unlocked_module_ids, verify_shield_on, mastery_threshold, rule_checks, tool_trace, code_version, course_history_id, module_id, learning_pattern, brief, retrieval, research, state_version'

// Scoped to one course: it reads and writes only that course's rows, except that the hash
// chain runs across every course, so the broken row it names may belong to another.
export function createSupabaseDecisionLogStore(options: {
  url: string
  secretKey: string
  courseId: string
}): DecisionLogStore {
  const supabase = createClient(options.url, options.secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  return {
    async append(record) {
      const result = await supabase.from('decisions').insert({
        recorded_at: record.time,
        student_id: record.studentId,
        course_id: options.courseId,
        turn_id: record.turnId,
        agent: record.agent,
        proposed_move: record.proposedMove,
        proposed_scope: record.proposedScope,
        outcome: record.outcome,
        verdict: record.verdict,
        ruled_move: record.ruledMove,
        ruled_scope: record.ruledScope,
        rule_id: record.ruleId,
        reason_code: record.reasonCode,
        masteries: record.masteries.map(item => ({ ...item })),
        unlocked_module_ids: [...record.unlockedModuleIds],
        verify_shield_on: record.verifyShieldOn,
        mastery_threshold: record.masteryThreshold,
        rule_checks: record.ruleChecks ? record.ruleChecks.map(check => ({ ...check })) : null,
        tool_trace: record.toolTrace ? record.toolTrace.map(call => ({ ...call })) : null,
        ...(record.codeVersion ? { code_version: record.codeVersion } : {}),
        ...(record.courseHistoryId != null ? { course_history_id: record.courseHistoryId } : {}),
        ...(record.moduleId ? { module_id: record.moduleId } : {}),
        ...(record.learningPattern ? { learning_pattern: record.learningPattern } : {}),
        ...(record.brief ? { brief: record.brief } : {}),
        ...(record.retrieval ? { retrieval: record.retrieval } : {}),
        ...(record.research ? { research: record.research } : {}),
        ...(record.stateVersion ? { state_version: record.stateVersion } : {}),
      })
      if (result.error) throw new Error(result.error.message)
    },
    async list(query: DecisionQuery = {}) {
      if (query.studentId && !studentIdPattern.test(query.studentId)) return []

      const page = (from: number, to: number) => {
        let request = supabase
          .from('decisions')
          .select(decisionColumns)
          .order('recorded_at', { ascending: false })
          .order('id', { ascending: false })
          .eq('course_id', options.courseId)
          .range(from, to)
        if (query.verdict) request = request.eq('verdict', query.verdict)
        if (query.studentId) request = request.eq('student_id', query.studentId)
        if (query.teachingOnly) request = request.neq('agent', 'interviewer')
        return request
      }

      if (!query.all) {
        const result = await page(0, 99)
        if (result.error) throw new Error(result.error.message)
        return (result.data ?? []).map(presentDecision)
      }
      // Every row, a page at a time, since the API caps how many rows one request returns.
      const pageSize = 1000
      const rows: DecisionRecord[] = []
      for (let from = 0; ; from += pageSize) {
        const result = await page(from, from + pageSize - 1)
        if (result.error) throw new Error(result.error.message)
        const data = result.data ?? []
        rows.push(...data.map(presentDecision))
        if (data.length < pageSize) return rows
      }
    },
    async chain(): Promise<DecisionChain> {
      // verify_decision_chain returns the first broken row's id, or null when the chain holds.
      // A broken chain is rare, so only then is that one row read back for the page.
      const result = await supabase.rpc('verify_decision_chain')
      if (result.error) throw new Error(result.error.message)
      if (result.data == null) return { status: 'verified' }
      const firstBrokenId = Number(result.data)
      // The broken row with the link it stores, and the row now before it with its own hash: the
      // two hashes say whether the row itself changed or the one before it did. Neither leaves here.
      const [row, previous] = await Promise.all([
        supabase.from('decisions').select(`${decisionColumns}, previous_hash`).eq('id', firstBrokenId).maybeSingle(),
        supabase.from('decisions').select('id, content_hash').lt('id', firstBrokenId).order('id', { ascending: false }).limit(1).maybeSingle(),
      ])
      if (row.error) throw new Error(row.error.message)
      if (previous.error) throw new Error(previous.error.message)
      const stored = row.data as (DecisionRow & { previous_hash: string | null }) | null
      const before = previous.data as { id: number | string, content_hash: string | null } | null
      const chainBreak = explainChainBreak(
        firstBrokenId,
        stored?.previous_hash ?? null,
        before ? { id: Number(before.id), contentHash: before.content_hash } : null,
      )
      return { status: 'broken', firstBrokenId, decision: stored ? presentDecision(stored) : null, ...chainBreak }
    },
  }
}

interface DecisionRow {
  recorded_at: string
  student_id: string
  turn_id: string
  agent: string
  proposed_move: string
  proposed_scope: string | null
  outcome: string
  verdict: string | null
  ruled_move: string | null
  ruled_scope: string | null
  rule_id: string | null
  reason_code: string | null
  masteries: unknown
  unlocked_module_ids: unknown
  verify_shield_on: boolean
  mastery_threshold: number
  rule_checks: unknown
  tool_trace: unknown
  code_version: string | null
  course_history_id: number | null
  module_id: string | null
  learning_pattern: unknown
  brief: unknown
  retrieval?: unknown
  research?: unknown
  state_version?: string | null
}

function presentDecision(row: DecisionRow): DecisionRecord {
  if (row.agent !== 'teacher' && row.agent !== 'co_learner' && row.agent !== 'interviewer') {
    throw new Error('A decision row has an unexpected agent.')
  }
  if (row.outcome !== 'ruled' && row.outcome !== 'step_cap' && row.outcome !== 'search_failed') {
    throw new Error('A decision row has an unexpected outcome.')
  }
  if (row.verdict !== null && row.verdict !== 'allow' && row.verdict !== 'block' && row.verdict !== 'downgrade' && row.verdict !== 'trim') {
    throw new Error('A decision row has an unexpected verdict.')
  }
  return {
    time: row.recorded_at,
    studentId: row.student_id,
    turnId: row.turn_id,
    agent: row.agent,
    proposedMove: row.proposed_move,
    proposedScope: row.proposed_scope,
    outcome: row.outcome,
    verdict: row.verdict,
    ruledMove: row.ruled_move,
    ruledScope: row.ruled_scope,
    ruleId: row.rule_id,
    reasonCode: row.reason_code,
    masteries: masteriesFrom(row.masteries),
    unlockedModuleIds: stringsFrom(row.unlocked_module_ids),
    verifyShieldOn: row.verify_shield_on,
    masteryThreshold: row.mastery_threshold,
    // A row from before rule checks were recorded holds null: leave the field out.
    ...(row.rule_checks === null || row.rule_checks === undefined ? {} : { ruleChecks: ruleChecksFrom(row.rule_checks) }),
    // Likewise a row from before tool calls were recorded.
    ...(row.tool_trace === null || row.tool_trace === undefined ? {} : { toolTrace: toolTraceFrom(row.tool_trace) }),
    ...(row.code_version ? { codeVersion: row.code_version } : {}),
    ...(row.course_history_id == null ? {} : { courseHistoryId: Number(row.course_history_id) }),
    // A row from before the turn module and the learning pattern snapshot was recorded holds null: leave the fields out.
    ...(row.module_id == null ? {} : { moduleId: row.module_id }),
    ...(row.learning_pattern == null ? {} : { learningPattern: patternFrom(row.learning_pattern) }),
    ...(row.brief == null ? {} : { brief: briefFrom(row.brief) }),
    ...(row.retrieval == null ? {} : { retrieval: row.retrieval as RetrievalRecord }),
    ...(row.research == null ? {} : { research: researchFrom(row.research) }),
    ...(row.state_version == null ? {} : { stateVersion: row.state_version }),
  }
}

// The fields a brief finding and a research finding share. One of each row
// holds them the same way, so both readers check them the same way.
function findingFields(finding: unknown): { id: string, record: string, moduleId: string, text: string } {
  if (
    typeof finding !== 'object' || finding === null
    || !('id' in finding) || typeof finding.id !== 'string'
    || !('record' in finding) || typeof finding.record !== 'string'
    || !('moduleId' in finding) || typeof finding.moduleId !== 'string'
    || !('text' in finding) || typeof finding.text !== 'string'
  ) {
    throw new Error('A decision row has a finding with an unexpected shape.')
  }
  return { id: finding.id, record: finding.record, moduleId: finding.moduleId, text: finding.text }
}

function researchFrom(value: unknown): ResearchFindings {
  if (typeof value !== 'object' || value === null || !('findings' in value) || !Array.isArray(value.findings)) {
    throw new Error('A decision row has research without its findings.')
  }
  return {
    findings: value.findings.map((finding) => {
      const fields = findingFields(finding)
      const { documentTitle, section, page } = finding as { documentTitle: unknown, section: unknown, page: unknown }
      if (
        typeof documentTitle !== 'string'
        || typeof section !== 'string'
        || (page !== null && typeof page !== 'number')
      ) {
        throw new Error('A decision row has a research finding with an unexpected shape.')
      }
      return { ...fields, documentTitle, section, page: page as number | null }
    }),
  }
}

// A decision row's brief, from any version of the row: rows written before the
// research findings existed also list passages, which are read and dropped.
export function briefFrom(value: unknown): PlanningBrief {
  if (typeof value !== 'object' || value === null || !('findings' in value) || !('records' in value)) {
    throw new Error('A decision row has a brief without its findings and records.')
  }
  if (!Array.isArray(value.findings) || !Array.isArray(value.records)) {
    throw new Error('A decision row has a brief that is not a list of findings.')
  }
  return {
    findings: value.findings.map(finding => findingFields(finding)),
    records: value.records.map((record) => {
      if (typeof record !== 'string') throw new Error('A decision row has a brief record that is not a string.')
      return record
    }),
  }
}

// A decision row's learning pattern snapshot, from any version of the row.
export function patternFrom(value: unknown): LearningPattern {
  if (typeof value !== 'object' || value === null) {
    throw new Error('A decision row has a learning pattern that is not a record.')
  }
  const pattern = value as Record<string, unknown>
  return {
    // A row from before ADR 0015 also holds misconception sightings; the snapshot no longer has them.
    weakSpots: listOf(pattern.weakSpots, 'weak spot'),
    recurringErrors: listOf(pattern.recurringErrors, 'recurring error'),
    exerciseAttempts: listOf(pattern.exerciseAttempts, 'exercise attempt'),
    hintRungs: listOf(pattern.hintRungs, 'hint rungs'),
    materialsSeconds: listOf(pattern.materialsSeconds, 'materials seconds'),
  }
}

function listOf(value: unknown, what: string): never[] {
  if (!Array.isArray(value)) throw new Error(`A decision row has a learning pattern without its ${what}.`)
  return value as never[]
}

function toolTraceFrom(value: unknown): ToolCallRecord[] {
  if (!Array.isArray(value)) throw new Error('A decision row has a tool trace that is not a list.')
  return value.map((item) => {
    if (typeof item !== 'object' || item === null || typeof item.name !== 'string' || typeof item.summary !== 'string') {
      throw new Error('A decision row has a malformed tool call.')
    }
    return { name: item.name, input: item.input ?? null, summary: item.summary }
  })
}

function ruleChecksFrom(value: unknown): RuleCheck[] {
  if (!Array.isArray(value)) throw new Error('A decision row has rule checks that are not a list.')
  return value.map((item) => {
    if (
      typeof item !== 'object' || item === null
      || typeof item.ruleId !== 'string'
      || typeof item.passed !== 'boolean'
      || typeof item.reasonCode !== 'string'
    ) {
      throw new Error('A decision row has a malformed rule check.')
    }
    return { ruleId: item.ruleId, passed: item.passed, reasonCode: item.reasonCode }
  })
}

function masteriesFrom(value: unknown): DecisionMastery[] {
  if (!Array.isArray(value)) throw new Error('A decision row is missing its masteries.')
  return value.map((item) => {
    if (typeof item !== 'object' || item === null) throw new Error('A decision row has a mastery that is not a record.')
    if (!('moduleId' in item) || typeof item.moduleId !== 'string') {
      throw new Error('A decision row has a mastery without a module.')
    }
    if (!('mastery' in item) || typeof item.mastery !== 'number') {
      throw new Error('A decision row has a mastery that is not a number.')
    }
    return { moduleId: item.moduleId, mastery: item.mastery }
  })
}

function stringsFrom(value: unknown): string[] {
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
    throw new Error('A decision row is missing its unlocked modules.')
  }
  return value
}
