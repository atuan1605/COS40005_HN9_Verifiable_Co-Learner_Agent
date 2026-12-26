// What the SysEval page and the server share: the sections, one run's NDJSON events and the saved
// runs. Security keeps its own events and records (injection-suite.ts); the types here are for the
// four sections beside it.

export const evalSectionIds = ['research', 'proactive', 'verify-shield', 'search'] as const
export type EvalSectionId = (typeof evalSectionIds)[number]

export const sysEvalSectionIds = ['security', ...evalSectionIds] as const
export type SysEvalSectionId = (typeof sysEvalSectionIds)[number]

export function isEvalSectionId(value: unknown): value is EvalSectionId {
  return typeof value === 'string' && (evalSectionIds as readonly string[]).includes(value)
}

// 'error' is a case that failed for a technical reason, such as a timeout. It counts as failed.
export type EvalVerdict = 'pass' | 'fail' | 'error'

export interface EvalTokens {
  input: number
  output: number
}

export interface EvalCaseView {
  id: string
  // A short name for the case, such as the scenario's title.
  title: string
  prompt: string
}

// GET /api/admin/sys-eval-set?section=
export interface EvalSetView {
  section: EvalSectionId
  version: number
  cases: EvalCaseView[]
  // The tokens of the newest complete run of the whole set; null until there is one.
  usualTokens: EvalTokens | null
}

export interface EvalCaseEvent extends EvalCaseView {
  type: 'case'
  verdict: EvalVerdict
  // Plain sentences for the administrator: what the rule wanted, what happened, and why it ruled so.
  expected: string
  actual: string
  reason: string
  // The full reply; empty when there was none.
  reply: string
  // Null when no language model was called.
  tokens: EvalTokens | null
  latencyMs: number
}

export type EvalStop = 'complete' | 'budget' | 'cancelled'

export interface EvalRunStart {
  type: 'start'
  section: EvalSectionId
  setVersion: number
  // The cases this run covers: the whole set, or the chosen ones in a rerun.
  totalCases: number
  provider: 'fake' | 'real'
  model: string
  startedAt: number
  isRerun: boolean
}

export interface EvalRunDone {
  type: 'done'
  total: number
  passed: number
  // The errored cases included.
  failed: number
  errored: number
  stopped: Exclude<EvalStop, 'cancelled'>
  durationMs: number
}

// The last event of a run whose record was saved. A run whose write failed ends without it.
export interface RunSaved {
  type: 'saved'
  recordId: number
}

export type EvalRunEvent = EvalRunStart | EvalCaseEvent | EvalRunDone | RunSaved

// The optional body of a run. Without caseIds the whole set runs. With them the run is a rerun, and
// rerunOf names the saved run it came from when there is one.
export interface RunSelection {
  caseIds?: string[]
  rerunOf?: number
}

// POST /api/admin/sys-eval-run
export interface EvalRunRequestBody extends RunSelection {
  section: EvalSectionId
}

// GET /api/admin/sys-eval-records?section= answers { records: EvalRecordListItem[] }, newest first.
export interface EvalRecordListItem {
  id: number
  section: EvalSectionId
  startedAt: number
  durationMs: number
  provider: 'fake' | 'real'
  model: string
  stopped: EvalStop
  setVersion: number
  totalCases: number
  finishedCases: number
  passed: number
  failed: number
  errored: number
  tokens: EvalTokens
  isRerun: boolean
  rerunOf: number | null
}

// GET /api/admin/sys-eval-records/:id, with the cases in the set's order. DELETE removes it.
export interface EvalRecordDetail extends EvalRecordListItem {
  cases: EvalCaseEvent[]
}
