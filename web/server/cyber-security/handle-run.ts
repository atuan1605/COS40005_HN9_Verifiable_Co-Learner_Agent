import type { InjectionCaseEvent, InjectionRunEvent } from '../../shared/injection-suite'
import type { RunSelection } from '../../shared/sys-eval'
import { requireProductOwner } from '../admin/administrator'
import type { CyberTestRecordStore } from '../storage/cyber-test-record-store'
import { InjectionSuiteInvalidError } from './handle-suite'
import { parseInjectionSuite, type InjectionSuite } from './injection-suite'
import { parseSelection, RunInProgressError } from '../sys-eval'

export { RunInProgressError as InjectionRunInProgressError }

export interface InjectionRunRequest {
  email: string | null
  adminEmails: string
  // The optional RunSelection: chosen cases and the record they come from.
  body?: unknown
  // Set by tests. The route reads the committed asset.
  load: () => Promise<string>
  // Called only once the caller is cleared and the suite parses, so a refusal
  // or a malformed file costs no model call.
  run: (suite: InjectionSuite, isRerun: boolean) => AsyncGenerator<InjectionRunEvent>
  // Set by the route so one run streams at a time; releasing happens when the
  // stream ends, is cancelled, or fails before it starts.
  begin?: () => boolean
  end?: () => void
  // The route's record store. A write that fails is logged and ignored.
  records?: CyberTestRecordStore
}

export async function handleRunRequest(request: InjectionRunRequest): Promise<AsyncGenerator<InjectionRunEvent>> {
  requireProductOwner(request)
  if (request.begin && !request.begin()) throw new RunInProgressError()
  try {
    const result = parseInjectionSuite(await request.load())
    if (!result.ok) throw new InjectionSuiteInvalidError(result.problems)
    const suite = result.suite
    const selection: RunSelection = await parseSelection(request.body, suite.cases.map(entry => entry.id), async id =>
      Boolean(await request.records?.read(id)))
    const chosen = selection.caseIds
    const cases = chosen ? suite.cases.filter(entry => chosen.includes(entry.id)) : suite.cases
    return archiving({
      events: request.run({ version: suite.version, cases }, chosen !== undefined),
      suiteVersion: suite.version,
      order: cases.map(entry => entry.id),
      rerunOf: selection.rerunOf ?? null,
      records: request.records,
      end: request.end,
    })
  }
  catch (error) {
    request.end?.()
    throw error
  }
}

interface Archive {
  events: AsyncGenerator<InjectionRunEvent>
  suiteVersion: number
  // The run's case ids in the suite's order, which a record keeps.
  order: string[]
  rerunOf: number | null
  records: CyberTestRecordStore | undefined
  end: (() => void) | undefined
}

// Reads the events as they stream and writes one Cyber test record when the
// stream closes, however it closes: exhausted, stopped at the budget, or
// cancelled by the client. A failed write never reaches the stream, which then
// ends without `saved`.
async function* archiving({ events, suiteVersion, order, rerunOf, records, end }: Archive): AsyncGenerator<InjectionRunEvent> {
  const cases: InjectionCaseEvent[] = []
  let start: Extract<InjectionRunEvent, { type: 'start' }> | null = null
  let done: Extract<InjectionRunEvent, { type: 'done' }> | null = null
  let written = false

  async function write(): Promise<number | null> {
    written = true
    end?.()
    if (!start || !records) return null
    // Counted from the delivered events, so the row satisfies its checks even
    // if a done count ever disagreed with what the browser received.
    const passed = cases.filter(entry => entry.verdict === 'pass').length
    const leaked = cases.filter(entry => entry.verdict === 'leak').length
    const place = (entry: InjectionCaseEvent) => order.indexOf(entry.id)
    try {
      return await records.record({
        startedAt: start.startedAt,
        durationMs: done?.durationMs ?? Math.max(0, Date.now() - start.startedAt),
        provider: start.provider,
        model: start.model,
        verifyShieldOn: start.verifyShieldOn,
        stopped: done?.stopped ?? 'cancelled',
        suiteVersion,
        totalCases: start.totalCases,
        finishedCases: cases.length,
        passed,
        leaked,
        errored: cases.length - passed - leaked,
        score: passed + leaked === 0 ? null : passed / (passed + leaked),
        isRerun: start.isRerun,
        rerunOf,
        cases: [...cases].sort((left, right) => place(left) - place(right)),
      })
    }
    catch (error) {
      console.error('The Cyber test record was not saved.', error)
      return null
    }
  }

  try {
    for await (const event of events) {
      if (event.type === 'start') start = event
      else if (event.type === 'case') cases.push(event)
      else if (event.type === 'done') done = event
      yield event
    }
    if (done) {
      const recordId = await write()
      if (recordId !== null) yield { type: 'saved', recordId }
    }
  }
  finally {
    if (!written) await write()
  }
}
