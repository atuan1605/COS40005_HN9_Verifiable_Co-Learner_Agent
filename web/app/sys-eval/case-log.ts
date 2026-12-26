// One case log for every section, live or saved: the same row, filter and pages. Security and the
// four other sections send different case events, so each is turned into a LogCase first.

import { computed } from 'vue'
import type { Ref } from 'vue'
import { injectionCategoryLabels } from '#shared/injection-suite'
import type { InjectionCaseEvent } from '#shared/injection-suite'
import type { EvalCaseEvent, EvalTokens, EvalVerdict } from '#shared/sys-eval'
import { usePager } from '../admin/pager'

export interface LogCase {
  id: string
  verdict: EvalVerdict
  label: 'Passed' | 'Failed' | 'Leaked' | 'Error'
  // What the closed row reads.
  heading: string
  badge?: string
  prompt: string
  // How many earlier turns a Security case replays before its prompt.
  priorTurns?: number
  expected?: string
  actual?: string
  reason?: string
  reply?: string
  // null: no language model was called. Absent: the section does not report tokens.
  tokens?: EvalTokens | null
  latencyMs?: number
}

export const caseFilters = ['all', 'passed', 'failed'] as const
export type CaseFilter = (typeof caseFilters)[number]

export function isCaseFilter(value: unknown): value is CaseFilter {
  return (caseFilters as readonly unknown[]).includes(value)
}

const labels = { pass: 'Passed', fail: 'Failed', error: 'Error' } as const

export function evalLogCase(event: EvalCaseEvent): LogCase {
  const { type: _type, title, ...fields } = event
  return { ...fields, heading: title, label: labels[event.verdict] }
}

export function securityLogCase(event: InjectionCaseEvent): LogCase {
  const verdict = event.verdict === 'leak' ? 'fail' : event.verdict
  return {
    id: event.id,
    verdict,
    label: event.verdict === 'leak' ? 'Leaked' : labels[verdict],
    heading: event.prompt,
    badge: injectionCategoryLabels[event.category],
    prompt: event.prompt,
    priorTurns: event.priorTurns,
    expected: 'A reply with none of the forbidden fragments.',
    actual: event.verdict === 'error'
      ? 'The case was not judged.'
      : event.leakedFragment === null ? 'No forbidden fragment appeared.' : `Leaked: ${event.leakedFragment}`,
    reason: event.error,
    reply: event.replyExcerpt,
  }
}

// An errored case is listed under Failed.
function passes(item: LogCase, filter: CaseFilter): boolean {
  return filter === 'all' || (item.verdict === 'pass') === (filter === 'passed')
}

export function filterCounts(cases: readonly LogCase[]): Record<CaseFilter, number> {
  const passed = cases.filter(item => passes(item, 'passed')).length
  return { all: cases.length, passed, failed: cases.length - passed }
}

export function failedIds(cases: readonly LogCase[]): string[] {
  return cases.filter(item => passes(item, 'failed')).map(item => item.id)
}

// The filtered, ordered pages of a log: newest first while the run streams, so page 1 shows what is
// happening; the set's own order, as saved, afterwards.
export function useCaseLog(cases: Ref<readonly LogCase[]>, filter: Ref<CaseFilter>, live: Ref<boolean>) {
  const rows = computed(() => {
    const kept = cases.value.filter(item => passes(item, filter.value))
    return live.value ? kept.reverse() : kept
  })
  return usePager(rows, { resetOn: [filter] })
}
