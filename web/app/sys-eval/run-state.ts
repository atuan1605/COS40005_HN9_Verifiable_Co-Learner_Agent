// The live run of one SysEval section as shared app state. The fetch and timer live in the
// useSysEvalRun composable; this file only folds one event at a time so the state survives
// navigation without depending on a page instance.

import type { InjectionCaseEvent, InjectionRunEvent } from '#shared/injection-suite'
import type { EvalCaseEvent, EvalRunEvent, RunSelection, SysEvalSectionId } from '#shared/sys-eval'

export type RunCaseEvent = InjectionCaseEvent | EvalCaseEvent
export type RunEvent = InjectionRunEvent | EvalRunEvent

export interface RunState {
  running: boolean
  // The stream is open: it stays so after done, until the saved event and the close.
  open: boolean
  cancelled: boolean
  provider: 'fake' | 'real' | null
  cases: RunCaseEvent[]
  stopped: 'complete' | 'budget' | null
  error: string
  totalCases: number
  model: string
  startedAt: number
  durationMs: number | null
  // Security only: the switch as the run captured it.
  runShield: boolean | null
  isRerun: boolean
  rerunOf: number | null
  // The record the finished run was saved as; null until the server says.
  recordId: number | null
  requestedAt: number
  now: number
}

export type RunAction =
  | { type: 'start', at: number, rerunOf?: number }
  | { type: 'event', event: RunEvent, at: number }
  | { type: 'cancel' }
  | { type: 'finish', error?: string }
  | { type: 'tick', at: number }

export function initialRunState(): RunState {
  return {
    running: false,
    open: false,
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
    isRerun: false,
    rerunOf: null,
    recordId: null,
    requestedAt: 0,
    now: 0,
  }
}

export function reduceRun(state: RunState, action: RunAction): RunState {
  switch (action.type) {
    case 'start':
      return {
        ...initialRunState(),
        running: true,
        open: true,
        rerunOf: action.rerunOf ?? null,
        requestedAt: action.at,
        now: action.at,
      }
    case 'event':
      return acceptEvent(state, action.event, action.at)
    case 'cancel':
      return { ...state, running: false, open: false, cancelled: true }
    case 'finish':
      return { ...state, running: false, open: false, error: action.error ?? state.error }
    case 'tick':
      return state.running ? { ...state, now: action.at } : state
  }
}

function acceptEvent(state: RunState, event: RunEvent, at: number): RunState {
  if (event.type === 'saved') return state.open ? { ...state, recordId: event.recordId } : state
  if (!state.running || state.cancelled) return state

  if (event.type === 'start') {
    return {
      ...state,
      now: at,
      provider: event.provider,
      model: event.model,
      startedAt: event.startedAt,
      totalCases: event.totalCases,
      isRerun: event.isRerun,
      runShield: 'verifyShieldOn' in event ? event.verifyShieldOn : null,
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

// Whether Security's Run view offers to turn the VerifyShield back on: the run has ended, however
// it ended, with the VerifyShield it captured off, and the setting is still off. The view passes in
// the current setting, so this stays pure; once the setting is on again the offer goes away.
export function offersShieldBackOn(state: RunState, shieldOn: boolean | undefined): boolean {
  return !state.running && state.runShield === false && shieldOn === false
}

// Security keeps its own route and sends a body only for a rerun.
export function runRequest(section: SysEvalSectionId, selection?: RunSelection): { url: string, init: RequestInit } {
  const body = section === 'security' ? selection : { section, ...selection }
  return {
    url: section === 'security' ? '/api/admin/security-run' : '/api/admin/sys-eval-run',
    init: body
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
      : { method: 'POST' },
  }
}

export function startErrorMessage(section: SysEvalSectionId, status: number): string {
  if (status === 409) return 'A run is already in progress.'
  if (status === 403) return 'This page is for the administrator.'
  if (status === 400) return 'The server does not know a chosen case. Reload and try again.'
  if (status === 500 && section === 'security') return 'The injection suite is invalid, so the run could not start.'
  return 'The run could not start.'
}
