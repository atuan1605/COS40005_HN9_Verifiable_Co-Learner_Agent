import { isEvalSectionId, type EvalCaseEvent, type EvalRunEvent, type EvalRunStart, type EvalRunDone, type EvalSectionId } from '../../shared/sys-eval'
import { requireProductOwner } from '../admin/administrator'
import type { EvalRecordStore } from '../storage/sys-eval-record-store'
import { runCases, type RunLimits } from './run-cases'
import { InvalidRunError, parseSelection, RunInProgressError, type RunGuard } from './run-rules'
import { erroredOutcome, evalSections, type EvalRunSetup, type EvalSectionCase } from './sections'

export interface EvalRunRequest extends RunLimits {
  email: string | null
  adminEmails: string
  body: unknown
  records: EvalRecordStore
  guard: RunGuard
  // Called only once the caller and the selection are cleared, so a refusal costs no model call.
  setup: (section: EvalSectionId) => Promise<EvalRunSetup>
}

export async function handleEvalRunRequest(request: EvalRunRequest): Promise<AsyncGenerator<EvalRunEvent>> {
  requireProductOwner(request)
  const section = (request.body as { section?: unknown } | null | undefined)?.section
  if (!isEvalSectionId(section)) throw new InvalidRunError('Unknown section.')
  const definition = evalSections[section]
  const selection = await parseSelection(request.body, definition.cases.map(entry => entry.id), async id =>
    (await request.records.read(id))?.section === section)
  if (!request.guard.begin()) throw new RunInProgressError()
  try {
    const setup = await request.setup(section)
    const run = definition.prepare(setup)
    const chosen = selection.caseIds
    const cases = chosen ? definition.cases.filter(entry => chosen.includes(entry.id)) : definition.cases
    return stream({ request, section, setup, cases, run, version: definition.version, isRerun: chosen !== undefined, rerunOf: selection.rerunOf ?? null })
  }
  catch (error) {
    request.guard.end()
    throw error
  }
}

interface Run {
  request: EvalRunRequest
  section: EvalSectionId
  setup: EvalRunSetup
  cases: readonly EvalSectionCase[]
  run: (id: string) => Promise<Omit<EvalCaseEvent, 'type' | 'id' | 'title' | 'prompt' | 'expected'>>
  version: number
  isRerun: boolean
  rerunOf: number | null
}

// Streams the run and writes one record when it closes, however it closes: exhausted, stopped at
// the budget, or cancelled. A failed write never reaches the stream, which then ends without
// `saved`.
async function* stream({ request, section, setup, cases, run, version, isRerun, rerunOf }: Run): AsyncGenerator<EvalRunEvent> {
  const startedAt = Date.now()
  const start: EvalRunStart = {
    type: 'start', section, setVersion: version, totalCases: cases.length,
    provider: setup.provider, model: setup.model, startedAt, isRerun,
  }
  const finished: EvalCaseEvent[] = []
  let done: EvalRunDone | null = null
  let written = false
  const event = ({ id, title, prompt, expected }: EvalSectionCase, outcome: Awaited<ReturnType<Run['run']>>): EvalCaseEvent =>
    ({ type: 'case', id, title, prompt, expected, ...outcome })
  const counts = () => ({
    passed: finished.filter(entry => entry.verdict === 'pass').length,
    failed: finished.filter(entry => entry.verdict !== 'pass').length,
    errored: finished.filter(entry => entry.verdict === 'error').length,
  })

  async function write(): Promise<number | null> {
    written = true
    request.guard.end()
    try {
      return await request.records.record({
        section,
        startedAt,
        durationMs: done?.durationMs ?? Math.max(0, Date.now() - startedAt),
        provider: setup.provider,
        model: setup.model,
        stopped: done?.stopped ?? 'cancelled',
        setVersion: version,
        totalCases: cases.length,
        finishedCases: finished.length,
        ...counts(),
        tokens: finished.reduce(
          (total, entry) => ({ input: total.input + (entry.tokens?.input ?? 0), output: total.output + (entry.tokens?.output ?? 0) }),
          { input: 0, output: 0 },
        ),
        isRerun,
        rerunOf,
        // In the set's order, not the order they finished.
        cases: cases.flatMap(entry => finished.filter(item => item.id === entry.id)),
      })
    }
    catch (error) {
      console.error('The evaluation record was not saved.', error)
      return null
    }
  }

  try {
    yield start
    const results = runCases(cases, async entry => event(entry, await run(entry.id)), {
      ...request,
      onError: (entry, error) => event(entry, erroredOutcome(error)),
    })
    let next = await results.next()
    while (!next.done) {
      finished.push(next.value)
      yield next.value
      next = await results.next()
    }
    // A cancelled run has no done event.
    if (next.value === 'cancelled') return
    done = { type: 'done', total: cases.length, ...counts(), stopped: next.value, durationMs: Date.now() - startedAt }
    yield done
    const recordId = await write()
    if (recordId !== null) yield { type: 'saved', recordId }
  }
  finally {
    if (!written) await write()
  }
}
