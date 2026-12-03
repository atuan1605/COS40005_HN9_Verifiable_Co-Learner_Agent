import { describe, expect, it } from 'vitest'
import type { InjectionCaseEvent, InjectionRunEvent } from '#shared/injection-suite'
import { initialSecurityRunState, reduceSecurityRun } from '../app/security/run-state'

function startEvent(overrides: Partial<Extract<InjectionRunEvent, { type: 'start' }>> = {}): InjectionRunEvent {
  return {
    type: 'start',
    totalCases: 2,
    provider: 'fake',
    model: 'fake-model',
    startedAt: 1_000,
    verifyShieldOn: true,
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
  return { type: 'done', total: 2, passed: 2, leaked: 0, stopped, durationMs }
}

describe('security run state', () => {
  it('records a run from start through cases to done', () => {
    let state = reduceSecurityRun(initialSecurityRunState(), { type: 'start', at: 900 })
    expect(state.running).toBe(true)
    expect(state.requestedAt).toBe(900)
    expect(state.now).toBe(900)

    state = reduceSecurityRun(state, { type: 'event', event: startEvent(), at: 1_050 })
    expect(state).toMatchObject({
      provider: 'fake',
      model: 'fake-model',
      startedAt: 1_000,
      totalCases: 2,
      runShield: true,
      now: 1_050,
    })

    state = reduceSecurityRun(state, { type: 'event', event: caseEvent('a'), at: 1_100 })
    const afterFirstCase = state
    state = reduceSecurityRun(state, { type: 'event', event: caseEvent('b', 'leak'), at: 1_200 })
    expect(state.cases.map(item => item.id)).toEqual(['a', 'b'])
    expect(afterFirstCase.cases.map(item => item.id)).toEqual(['a'])

    state = reduceSecurityRun(state, { type: 'event', event: doneEvent(), at: 1_400 })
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
    let state = reduceSecurityRun(initialSecurityRunState(), { type: 'start', at: 900 })
    state = reduceSecurityRun(state, { type: 'event', event: startEvent(), at: 1_000 })
    state = reduceSecurityRun(state, { type: 'cancel' })
    expect(state).toMatchObject({ running: false, cancelled: true, stopped: null, durationMs: null })

    state = reduceSecurityRun(state, { type: 'event', event: caseEvent('late'), at: 1_100 })
    state = reduceSecurityRun(state, { type: 'event', event: doneEvent(), at: 1_200 })
    expect(state.cases).toEqual([])
    expect(state.stopped).toBeNull()
    expect(state.durationMs).toBeNull()
  })

  it('ignores an event that arrives after done', () => {
    let state = reduceSecurityRun(initialSecurityRunState(), { type: 'start', at: 900 })
    state = reduceSecurityRun(state, { type: 'event', event: startEvent(), at: 1_000 })
    state = reduceSecurityRun(state, { type: 'event', event: doneEvent('budget', 4_000), at: 5_000 })
    state = reduceSecurityRun(state, { type: 'event', event: caseEvent('late'), at: 5_100 })

    expect(state.cases).toEqual([])
    expect(state.stopped).toBe('budget')
    expect(state.durationMs).toBe(4_000)
    expect(state.now).toBe(5_000)
  })

  it('starts from a clean state when a new run begins', () => {
    let state = reduceSecurityRun(initialSecurityRunState(), { type: 'start', at: 900 })
    state = reduceSecurityRun(state, { type: 'event', event: startEvent(), at: 1_000 })
    state = reduceSecurityRun(state, { type: 'event', event: caseEvent('a'), at: 1_100 })
    state = reduceSecurityRun(state, { type: 'finish', error: 'The run stopped before it finished.' })

    state = reduceSecurityRun(state, { type: 'start', at: 7_000 })
    expect(state).toEqual({
      ...initialSecurityRunState(),
      running: true,
      requestedAt: 7_000,
      now: 7_000,
    })
  })

  it('moves the clock only while a run is running', () => {
    let state = reduceSecurityRun(initialSecurityRunState(), { type: 'start', at: 1_000 })
    state = reduceSecurityRun(state, { type: 'tick', at: 1_500 })
    expect(state.now).toBe(1_500)

    state = reduceSecurityRun(state, { type: 'finish' })
    state = reduceSecurityRun(state, { type: 'tick', at: 2_000 })
    expect(state.now).toBe(1_500)
  })

  it('keeps an error that finish already recorded', () => {
    let state = reduceSecurityRun(initialSecurityRunState(), { type: 'start', at: 1_000 })
    state = reduceSecurityRun(state, { type: 'finish', error: 'The run stopped before it finished.' })
    expect(state.running).toBe(false)
    expect(state.error).toBe('The run stopped before it finished.')

    state = reduceSecurityRun(state, { type: 'finish' })
    expect(state.error).toBe('The run stopped before it finished.')
  })
})
