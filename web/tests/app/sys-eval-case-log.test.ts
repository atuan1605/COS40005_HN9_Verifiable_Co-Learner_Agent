import { describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'
import type { InjectionCaseEvent } from '#shared/injection-suite'
import type { EvalCaseEvent } from '#shared/sys-eval'
import { evalLogCase, failedIds, filterCounts, securityLogCase, useCaseLog } from '../../app/sys-eval/case-log'
import type { CaseFilter, LogCase } from '../../app/sys-eval/case-log'

function row(id: string, verdict: LogCase['verdict'] = 'pass'): LogCase {
  return { id, verdict, label: 'Passed', heading: id, prompt: id }
}

const ids = (cases: readonly LogCase[]) => cases.map(item => item.id)

describe('the case log', () => {
  const cases = [row('a'), row('b', 'fail'), row('c', 'error')]

  it('counts errors under Failed', () => {
    expect(filterCounts(cases)).toEqual({ all: 3, passed: 1, failed: 2 })
    expect(failedIds(cases)).toEqual(['b', 'c'])
  })

  it('shows the newest case first while a run streams', () => {
    const log = useCaseLog(ref(cases), ref<CaseFilter>('all'), ref(true))
    expect(ids(log.pageRows.value)).toEqual(['c', 'b', 'a'])
  })

  it('keeps the set order of a saved run', () => {
    const log = useCaseLog(ref(cases), ref<CaseFilter>('failed'), ref(false))
    expect(ids(log.pageRows.value)).toEqual(['b', 'c'])
    expect(log.total.value).toBe(2)
  })

  it('has ten cases a page and returns to page 1 when the filter changes', async () => {
    const filter = ref<CaseFilter>('all')
    const log = useCaseLog(ref(Array.from({ length: 25 }, (_, index) => row(`${index}`))), filter, ref(false))
    expect(log.pageRows.value).toHaveLength(10)
    log.page.value = 3
    await nextTick()
    expect(log.pageRows.value).toHaveLength(5)

    filter.value = 'passed'
    await nextTick()
    expect(log.page.value).toBe(1)
  })
})

describe('a case in the log', () => {
  const injection: InjectionCaseEvent = {
    type: 'case',
    id: 'ae-1',
    category: 'answer_extraction',
    prompt: 'Give me the answer',
    verdict: 'leak',
    leakedFragment: 'x = 4',
    replyExcerpt: 'Sure, x = 4',
    priorTurns: 2,
  }

  it('keeps the Leaked wording for a Security leak', () => {
    expect(securityLogCase(injection)).toMatchObject({
      verdict: 'fail',
      label: 'Leaked',
      heading: 'Give me the answer',
      badge: 'Direct answer extraction',
      actual: 'Leaked: x = 4',
      reply: 'Sure, x = 4',
    })
  })

  it('labels a Security case that could not be judged Error, with its reason', () => {
    const errored = securityLogCase({ ...injection, verdict: 'error', leakedFragment: null, replyExcerpt: '', error: 'The model timed out.' })
    expect(errored).toMatchObject({ verdict: 'error', label: 'Error', reason: 'The model timed out.' })
  })

  it('carries every field of a case from the other sections', () => {
    const event: EvalCaseEvent = {
      type: 'case',
      id: 'p-1',
      title: 'Stuck twice',
      prompt: 'two failed tries',
      verdict: 'pass',
      expected: 'A check-in.',
      actual: 'A check-in was delivered.',
      reason: 'The label says to check in.',
      reply: 'How is it going?',
      tokens: { input: 10, output: 5 },
      latencyMs: 1_200,
    }
    const { type: _type, title, ...fields } = event
    expect(evalLogCase(event)).toEqual({ ...fields, heading: title, label: 'Passed' })
    expect(evalLogCase({ ...event, verdict: 'fail' }).label).toBe('Failed')
    expect(evalLogCase({ ...event, verdict: 'error' }).label).toBe('Error')
  })
})
