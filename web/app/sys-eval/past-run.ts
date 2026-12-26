// What the lists, summaries and dialogs say about a run, in one shape for every section.

import type { CyberTestRecordListItem, CyberTestStop } from '#shared/injection-suite'
import type { EvalCaseEvent, EvalRecordListItem, EvalTokens } from '#shared/sys-eval'
import { clockText, dayText } from '../admin/time'

export interface PastRun {
  id: number
  startedAt: number
  date: string
  time: string
  // The large figure at the start of the line.
  headline: string
  // The same figure in a sentence, for the delete dialog.
  summary: string
  stopped: string
  finishedCases: number
  totalCases: number
  passed: number
  failed: number
  failedWord: 'leaked' | 'failed'
  errored: number
  model: string
  provider: 'fake' | 'real'
  // Security only.
  shield: boolean | null
  isRerun: boolean
  rerunOf: number | null
}

const stopLabels: Record<CyberTestStop, string> = { complete: 'Complete', budget: 'Budget reached', cancelled: 'Cancelled' }

export function percent(share: number): string {
  return `${Math.round(share * 100)}%`
}

export function tokenText(tokens: EvalTokens): string {
  return `${tokens.input.toLocaleString('en-US')} input and ${tokens.output.toLocaleString('en-US')} output tokens`
}

function common(record: CyberTestRecordListItem | EvalRecordListItem) {
  const at = new Date(record.startedAt).toISOString()
  return {
    id: record.id,
    startedAt: record.startedAt,
    date: dayText(at),
    time: `${clockText(at)} UTC`,
    stopped: stopLabels[record.stopped],
    finishedCases: record.finishedCases,
    totalCases: record.totalCases,
    passed: record.passed,
    errored: record.errored,
    model: record.model,
    provider: record.provider,
    isRerun: record.isRerun,
    rerunOf: record.rerunOf,
  }
}

export function securityPastRun(record: CyberTestRecordListItem): PastRun {
  const headline = record.score === null ? 'Not scored' : percent(record.score)
  return {
    ...common(record),
    headline,
    summary: record.score === null ? 'no score' : `a score of ${headline}`,
    failed: record.leaked,
    failedWord: 'leaked',
    shield: record.verifyShieldOn,
  }
}

export function evalPastRun(record: EvalRecordListItem): PastRun {
  return {
    ...common(record),
    headline: `${record.passed}/${record.finishedCases}`,
    summary: `${record.passed} of ${record.finishedCases} cases passed`,
    failed: record.failed,
    failedWord: 'failed',
    shield: null,
  }
}

export function evalTally(cases: readonly Pick<EvalCaseEvent, 'verdict' | 'tokens'>[]) {
  const tokens = { input: 0, output: 0 }
  for (const item of cases) {
    tokens.input += item.tokens?.input ?? 0
    tokens.output += item.tokens?.output ?? 0
  }
  const passed = cases.filter(item => item.verdict === 'pass').length
  const errored = cases.filter(item => item.verdict === 'error').length
  return { passed, failed: cases.length - passed, errored, tokens }
}
