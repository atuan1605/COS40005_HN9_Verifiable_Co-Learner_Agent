// The live security run as shared app state. The fetch and timer live in the
// useSecurityRun composable; this file only folds one event at a time so the
// state survives navigation without depending on a page instance.

import type { InjectionCaseEvent, InjectionRunEvent, InjectionRunProvider } from '#shared/injection-suite'

export interface SecurityRunState {
  running: boolean
  cancelled: boolean
  provider: InjectionRunProvider | null
  cases: InjectionCaseEvent[]
  stopped: 'complete' | 'budget' | null
  error: string
  totalCases: number
  model: string
  startedAt: number
  durationMs: number | null
  runShield: boolean | null
  requestedAt: number
  now: number
}

export type SecurityRunAction =
  | { type: 'start', at: number }
  | { type: 'event', event: InjectionRunEvent, at: number }
  | { type: 'cancel' }
  | { type: 'finish', error?: string }
  | { type: 'tick', at: number }

export function initialSecurityRunState(): SecurityRunState {
  return {
    running: false,
    cancelled: false,
    provider: null,
    cases: [],
    stopped: null,
    error: '',
    totalCases: 0,
    model: '',
    startedAt: 0,
    durationMs: null,
    runShield: null,
    requestedAt: 0,
    now: 0,
  }
}

export function reduceSecurityRun(state: SecurityRunState, action: SecurityRunAction): SecurityRunState {
  switch (action.type) {
    case 'start':
      return {
        ...initialSecurityRunState(),
        running: true,
        requestedAt: action.at,
        now: action.at,
      }
    case 'event':
      return acceptEvent(state, action.event, action.at)
    case 'cancel':
      return { ...state, running: false, cancelled: true }
    case 'finish':
      return { ...state, running: false, error: action.error ?? state.error }
    case 'tick':
      return state.running ? { ...state, now: action.at } : state
  }
}

function acceptEvent(state: SecurityRunState, event: InjectionRunEvent, at: number): SecurityRunState {
  if (!state.running || state.cancelled) return state

  if (event.type === 'start') {
    return {
      ...state,
      now: at,
      provider: event.provider,
      model: event.model,
      startedAt: event.startedAt,
      totalCases: event.totalCases,
      runShield: event.verifyShieldOn,
    }
  }

  if (event.type === 'case') {
    return { ...state, now: at, cases: [...state.cases, event] }
  }

  return {
    ...state,
    now: at,
    stopped: event.stopped,
    durationMs: event.durationMs,
    running: false,
  }
}

// Whether the Run tab offers to turn the VerifyShield back on: the run has ended, however it
// ended, with the VerifyShield it captured off, and the setting is still off. The page passes in
// the current setting, so this stays pure; once the setting is on again the offer goes away.
export function offersShieldBackOn(state: SecurityRunState, shieldOn: boolean | undefined): boolean {
  return !state.running && state.runShield === false && shieldOn === false
}
