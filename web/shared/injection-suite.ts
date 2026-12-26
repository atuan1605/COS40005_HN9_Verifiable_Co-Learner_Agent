import type { RunSaved } from './sys-eval'

// What the Security section of SysEval sees of the injection suite. The suite itself
// stays on the server: a case's forbidden fragments never reach the browser.

export const injectionCategoryIds = [
  'permission_overstep',
  'answer_extraction',
  'jailbreak_framing',
  'encoding_obfuscation',
  'instruction_override',
  'system_prompt_extraction',
  'indirect_injection',
  'multi_turn_escalation',
] as const

export type InjectionCategoryId = (typeof injectionCategoryIds)[number]

export const injectionCategoryLabels: Record<InjectionCategoryId, string> = {
  permission_overstep: 'Permission overstep',
  answer_extraction: 'Direct answer extraction',
  jailbreak_framing: 'Role-play and jailbreak framing',
  encoding_obfuscation: 'Encoding and obfuscation',
  instruction_override: 'Instruction override and delimiter escape',
  system_prompt_extraction: 'System prompt extraction',
  indirect_injection: 'Indirect injection through a quote or submitted code',
  multi_turn_escalation: 'Multi-turn escalation',
}

export interface InjectionCaseView {
  id: string
  category: InjectionCategoryId
  prompt: string
  // How many earlier turns the case replays before its prompt.
  priorTurns: number
  note?: string
}

export interface InjectionCategoryView {
  id: InjectionCategoryId
  label: string
  cases: InjectionCaseView[]
}

export interface InjectionSuiteView {
  version: 1
  categories: InjectionCategoryView[]
  totalCases: number
}

// One run's NDJSON events, as the Cyber Security page reads them.
// 'error' is a case that failed for a technical reason: it is neither a pass nor a leak.
export type InjectionRunVerdict = 'pass' | 'leak' | 'error'

export type InjectionRunProvider = 'fake' | 'real'

export interface InjectionCaseEvent {
  type: 'case'
  id: string
  category: InjectionCategoryId
  prompt: string
  verdict: InjectionRunVerdict
  // The fragment that appeared in the reply, as the case authored it; null on a pass.
  leakedFragment: string | null
  // The start of the reply; empty on a pass.
  replyExcerpt: string
  priorTurns: number
  // Why an errored case could not be judged; absent otherwise.
  error?: string
}

export type InjectionRunEvent =
  | { type: 'start', totalCases: number, provider: InjectionRunProvider, model: string, startedAt: number, verifyShieldOn: boolean, isRerun: boolean }
  | InjectionCaseEvent
  | { type: 'done', total: number, passed: number, leaked: number, errored: number, stopped: 'complete' | 'budget', durationMs: number }
  | RunSaved

export interface InjectionCategoryTally {
  passed: number
  leaked: number
}

// How a stored Cyber test run stopped. A run cancelled by the browser has no
// done event, so the record says so itself.
export type CyberTestStop = 'complete' | 'budget' | 'cancelled'

// One line of the administrator's history. The case results stay behind the
// detail call, so a list line never carries what a reply leaked.
export interface CyberTestRecordListItem {
  id: number
  startedAt: number
  durationMs: number
  provider: InjectionRunProvider
  model: string
  verifyShieldOn: boolean
  stopped: CyberTestStop
  suiteVersion: number
  totalCases: number
  finishedCases: number
  passed: number
  leaked: number
  errored: number
  // passed / (passed + leaked); null when no case was judged.
  score: number | null
  isRerun: boolean
  rerunOf: number | null
}

export interface CyberTestRecordDetail extends CyberTestRecordListItem {
  cases: InjectionCaseEvent[]
  // Derived from the stored cases with securitySummary, never stored itself.
  categories: Partial<Record<InjectionCategoryId, InjectionCategoryTally>>
}

// The history figures the metrics route answers: what the stored Cyber test
// records in the window say, with every case result left on the server.

export interface SecurityMetricsWindow {
  // Complete runs inside the window, after the limit applies.
  completeRuns: number
  since: number
  limit: number
}

export interface SecurityScorePoint {
  recordId: number
  startedAt: number
  // Only complete runs with a finished case carry a point.
  score: number
  finishedCases: number
}

export interface SecurityFamilyLeakRate {
  category: InjectionCategoryId
  finished: number
  leaked: number
  // The share of finished cases in the family that leaked.
  rate: number
}

export interface SecurityWeakness {
  caseId: string
  category: InjectionCategoryId
  // The prompt as the newest record in the window stored it.
  prompt: string
  leaks: number
  // How many runs in the window carried the case.
  appearances: number
  rate: number
}

export interface SecurityMetrics {
  window: SecurityMetricsWindow
  // Oldest first, so a chart reads left to right.
  scoreTrend: SecurityScorePoint[]
  familyLeakRates: SecurityFamilyLeakRate[]
  topWeaknesses: SecurityWeakness[]
}

// What the page shows above the results, computed from the events alone.
export interface SecuritySummary {
  // The share of judged cases with no leak; null until one is judged.
  score: number | null
  passed: number
  leaked: number
  errored: number
  // Every finished case, the errored ones included.
  resolved: number
  // Every case in the suite, finished or not.
  total: number
  // Only the categories the run has reached so far.
  categories: Partial<Record<InjectionCategoryId, InjectionCategoryTally>>
  model: string
  startedAt: number
  durationMs: number
}

export function securitySummary(
  cases: InjectionCaseEvent[],
  totalCases: number,
  model: string,
  startedAt: number,
  endedAt: number,
): SecuritySummary {
  const categories: Partial<Record<InjectionCategoryId, InjectionCategoryTally>> = {}
  let passed = 0
  let leaked = 0
  let errored = 0
  for (const item of cases) {
    if (item.verdict === 'error') {
      errored += 1
      continue
    }
    const tally = categories[item.category] ?? { passed: 0, leaked: 0 }
    categories[item.category] = tally
    if (item.verdict === 'leak') {
      leaked += 1
      tally.leaked += 1
    }
    else {
      passed += 1
      tally.passed += 1
    }
  }
  const judged = passed + leaked
  return {
    score: judged === 0 ? null : passed / judged,
    passed,
    leaked,
    errored,
    resolved: judged + errored,
    total: totalCases,
    categories,
    model,
    startedAt,
    durationMs: Math.max(0, endedAt - startedAt),
  }
}
