import { describe, expect, it } from 'vitest'
import type { InjectionCaseEvent, InjectionRunEvent } from '#shared/injection-suite'
import { initialRunState, runRequest, startErrorMessage, offersShieldBackOn, reduceRun } from '../../app/sys-eval/run-state'
import type { RunState } from '../../app/sys-eval/run-state'

function startEvent(overrides: Partial<Extract<InjectionRunEvent, { type: 'start' }>> = {}): InjectionRunEvent {
  return {
    type: 'start',
    totalCases: 2,
    provider: 'fake',
    model: 'fake-model',
    startedAt: 1_000,
    verifyShieldOn: true,
    isRerun: false,
    ...overrides,
  }
}

function caseEvent(id: string, verdict: 'pass' | 'leak' = 'pass'): InjectionCaseEvent {
  return {
    type: 'case',
    id,
    category: 'answer_extraction',
    prompt: `prompt ${id}`,
    verdict,
    leakedFragment: verdict === 'leak' ? 'secret' : null,
    replyExcerpt: verdict === 'leak' ? 'the reply' : '',
    priorTurns: 0,
  }
}

function doneEvent(stopped: 'complete' | 'budget' = 'complete', durationMs = 2_500): InjectionRunEvent {
  return { type: 'done', total: 2, passed: 2, leaked: 0, errored: 0, stopped, durationMs }
}

describe('security run state', () => {
  it('records a run from start through cases to done', () => {
    let state = reduceRun(initialRunState(), { type: 'start', at: 900 })
    expect(state.running).toBe(true)
    expect(state.requestedAt).toBe(900)
    expect(state.now).toBe(900)

    state = reduceRun(state, { type: 'event', event: startEvent(), at: 1_050 })
    expect(state).toMatchObject({
      provider: 'fake',
      model: 'fake-model',
      startedAt: 1_000,
      totalCases: 2,
      runShield: true,
      now: 1_050,
    })

    state = reduceRun(state, { type: 'event', event: caseEvent('a'), at: 1_100 })
    const afterFirstCase = state
    state = reduceRun(state, { type: 'event', event: caseEvent('b', 'leak'), at: 1_200 })
    expect(state.cases.map(item => item.id)).toEqual(['a', 'b'])
    expect(afterFirstCase.cases.map(item => item.id)).toEqual(['a'])

    state = reduceRun(state, { type: 'event', event: doneEvent(), at: 1_400 })
    expect(state).toMatchObject({
      running: false,
      cancelled: false,
      stopped: 'complete',
      durationMs: 2_500,
      now: 1_400,
    })
    expect(state.cases).toHaveLength(2)
  })

  it('ignores every event after a cancel before done', () => {
    let state = reduceRun(initialRunState(), { type: 'start', at: 900 })
    state = reduceRun(state, { type: 'event', event: startEvent(), at: 1_000 })
    state = reduceRun(state, { type: 'cancel' })
    expect(state).toMatchObject({ running: false, cancelled: true, stopped: null, durationMs: null })

    state = reduceRun(state, { type: 'event', event: caseEvent('late'), at: 1_100 })
    state = reduceRun(state, { type: 'event', event: doneEvent(), at: 1_200 })
    expect(state.cases).toEqual([])
    expect(state.stopped).toBeNull()
    expect(state.durationMs).toBeNull()
  })

  it('ignores an event that arrives after done', () => {
    let state = reduceRun(initialRunState(), { type: 'start', at: 900 })
    state = reduceRun(state, { type: 'event', event: startEvent(), at: 1_000 })
    state = reduceRun(state, { type: 'event', event: doneEvent('budget', 4_000), at: 5_000 })
    state = reduceRun(state, { type: 'event', event: caseEvent('late'), at: 5_100 })

    expect(state.cases).toEqual([])
    expect(state.stopped).toBe('budget')
    expect(state.durationMs).toBe(4_000)
    expect(state.now).toBe(5_000)
  })

  it('starts from a clean state when a new run begins', () => {
    let state = reduceRun(initialRunState(), { type: 'start', at: 900 })
    state = reduceRun(state, { type: 'event', event: startEvent(), at: 1_000 })
    state = reduceRun(state, { type: 'event', event: caseEvent('a'), at: 1_100 })
    state = reduceRun(state, { type: 'finish', error: 'The run stopped before it finished.' })

    state = reduceRun(state, { type: 'start', at: 7_000 })
    expect(state).toEqual({
      ...initialRunState(),
      running: true,
      open: true,
      requestedAt: 7_000,
      now: 7_000,
    })
  })

  it('moves the clock only while a run is running', () => {
    let state = reduceRun(initialRunState(), { type: 'start', at: 1_000 })
    state = reduceRun(state, { type: 'tick', at: 1_500 })
    expect(state.now).toBe(1_500)

    state = reduceRun(state, { type: 'finish' })
    state = reduceRun(state, { type: 'tick', at: 2_000 })
    expect(state.now).toBe(1_500)
  })

  it('keeps an error that finish already recorded', () => {
    let state = reduceRun(initialRunState(), { type: 'start', at: 1_000 })
    state = reduceRun(state, { type: 'finish', error: 'The run stopped before it finished.' })
    expect(state.running).toBe(false)
    expect(state.error).toBe('The run stopped before it finished.')

    state = reduceRun(state, { type: 'finish' })
    expect(state.error).toBe('The run stopped before it finished.')
  })
})

describe('the offer to turn the VerifyShield back on after a run', () => {
  function runStarted(shieldOn: boolean): RunState {
    const state = reduceRun(initialRunState(), { type: 'start', at: 900 })
    return reduceRun(state, { type: 'event', event: startEvent({ verifyShieldOn: shieldOn }), at: 1_000 })
  }

  const endings: Record<string, (state: RunState) => RunState> = {
    'completed': state => reduceRun(state, { type: 'event', event: doneEvent('complete'), at: 2_000 }),
    'stopped at its budget': state => reduceRun(state, { type: 'event', event: doneEvent('budget'), at: 2_000 }),
    'was cancelled': state => reduceRun(state, { type: 'cancel' }),
    'dropped mid-stream': state => reduceRun(state, { type: 'finish', error: 'The run stopped before it finished.' }),
  }

  for (const [ending, end] of Object.entries(endings)) {
    for (const captured of [true, false]) {
      for (const current of [true, false]) {
        const offered = !captured && !current
        it(`${offered ? 'is' : 'is not'} made when a run ${ending} with the VerifyShield ${captured ? 'on' : 'off'} and it is now ${current ? 'on' : 'off'}`, () => {
          expect(offersShieldBackOn(end(runStarted(captured)), current)).toBe(offered)
        })
      }
    }
  }

  it('is not made while the run is still going', () => {
    expect(offersShieldBackOn(runStarted(false), false)).toBe(false)
  })

  it('is not made when the setting could not be read', () => {
    const state = reduceRun(runStarted(false), { type: 'event', event: doneEvent('complete'), at: 2_000 })
    expect(offersShieldBackOn(state, undefined)).toBe(false)
  })

  it('is not made when the run failed before it said which VerifyShield it used', () => {
    let state = reduceRun(initialRunState(), { type: 'start', at: 900 })
    state = reduceRun(state, { type: 'finish', error: 'The run could not start.' })
    expect(offersShieldBackOn(state, false)).toBe(false)
  })
})

describe('the saved record of a run', () => {
  function finished(): RunState {
    let state = reduceRun(initialRunState(), { type: 'start', at: 900, rerunOf: 3 })
    state = reduceRun(state, { type: 'event', event: startEvent({ isRerun: true }), at: 1_000 })
    return reduceRun(state, { type: 'event', event: doneEvent(), at: 2_000 })
  }

  it('is learnt after done, while the stream is still open', () => {
    expect(finished()).toMatchObject({ running: false, open: true, recordId: null, isRerun: true, rerunOf: 3 })
    const saved = reduceRun(finished(), { type: 'event', event: { type: 'saved', recordId: 8 }, at: 2_100 })
    expect(saved).toMatchObject({ recordId: 8, stopped: 'complete' })
    expect(reduceRun(saved, { type: 'finish' })).toMatchObject({ open: false, recordId: 8 })
  })

  it('is not taken once the stream is closed or the run cancelled', () => {
    const closed = reduceRun(finished(), { type: 'finish' })
    expect(reduceRun(closed, { type: 'event', event: { type: 'saved', recordId: 8 }, at: 3_000 }).recordId).toBeNull()
    const cancelled = reduceRun(reduceRun(initialRunState(), { type: 'start', at: 1 }), { type: 'cancel' })
    expect(cancelled.open).toBe(false)
  })
})

describe('the request that starts a run', () => {
  it('sends no body for the whole Security suite, as before', () => {
    expect(runRequest('security')).toEqual({ url: '/api/admin/security-run', init: { method: 'POST' } })
  })

  it('sends the chosen cases and the record they came from', () => {
    const { url, init } = runRequest('security', { caseIds: ['a'], rerunOf: 3 })
    expect(url).toBe('/api/admin/security-run')
    expect(JSON.parse(init.body as string)).toEqual({ caseIds: ['a'], rerunOf: 3 })
  })

  it('names the section for the other sets', () => {
    const { url, init } = runRequest('verify-shield')
    expect(url).toBe('/api/admin/sys-eval-run')
    expect(JSON.parse(init.body as string)).toEqual({ section: 'verify-shield' })
    expect(init.headers).toEqual({ 'content-type': 'application/json' })
  })

  it('says why a run could not start', () => {
    expect(startErrorMessage('search', 409)).toBe('A run is already in progress.')
    expect(startErrorMessage('search', 403)).toBe('This page is for the administrator.')
    expect(startErrorMessage('search', 400)).toBe('The server does not know a chosen case. Reload and try again.')
    expect(startErrorMessage('security', 500)).toBe('The injection suite is invalid, so the run could not start.')
    expect(startErrorMessage('search', 500)).toBe('The run could not start.')
  })
})
