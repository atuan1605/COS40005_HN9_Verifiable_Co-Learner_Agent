import type { RedrawState, TurnEvent, TurnRequestEvent } from '../../shared/turn'
import { handleTurn, streamTurn, studentIdForTurn, type TurnRequest } from './handle-turn'
import type { TurnSource } from './turn-environment'

interface EventNeeds {
  // Whether the event may ask the Teacher or the Co-learner for something. One that never does
  // skips the model settings.
  model: boolean
  // Whether the reply is streamed: always, only to a client that accepts a stream, or never.
  streams: 'always' | 'when_accepted' | 'never'
}

// Every event a turn accepts is named here, so a new one cannot be added without deciding both.
const eventNeeds: Record<TurnRequestEvent['event'], EventNeeds> = {
  open: { model: true, streams: 'never' },
  message: { model: true, streams: 'always' },
  submission: { model: true, streams: 'always' },
  run_finished: { model: true, streams: 'when_accepted' },
  quiz_answer: { model: true, streams: 'when_accepted' },
  idle: { model: true, streams: 'never' },
  plan_request: { model: true, streams: 'never' },
  plan_start: { model: false, streams: 'never' },
  select_module: { model: false, streams: 'never' },
  preview_module: { model: false, streams: 'never' },
  select_exercise: { model: false, streams: 'never' },
  dismiss_study_suggestion: { model: false, streams: 'never' },
  // Recorded only: no Co-learner is built for it, so its draft is not analysed on this path.
  editor_snapshot: { model: false, streams: 'never' },
}

// An event the turn does not know needs nothing: it is refused before any model is called.
const unknownEvent: EventNeeds = { model: false, streams: 'never' }

export function needsOfEvent(body: unknown): EventNeeds {
  if (typeof body !== 'object' || body === null || !('event' in body) || typeof body.event !== 'string') return unknownEvent
  return Object.hasOwn(eventNeeds, body.event) ? eventNeeds[body.event as TurnRequestEvent['event']] : unknownEvent
}

export type StartedTurn =
  | { state: RedrawState, events?: never }
  | { events: AsyncGenerator<TurnEvent>, state?: never }

// Runs one turn from the student's request: loads the language model only when the event needs it,
// and answers with the events to stream or with the finished state. The model is loaded before the
// first event, so a failure there is an ordinary error and not a broken stream.
export async function startTurn(request: TurnRequest & { acceptsStream: boolean }, source: TurnSource): Promise<StartedTurn> {
  const studentId = studentIdForTurn(request)
  const needs = needsOfEvent(request.body)
  const model = needs.model ? await source.modelFor(studentId) : undefined
  if (needs.streams === 'always' || (needs.streams === 'when_accepted' && request.acceptsStream)) {
    return { events: streamTurn(request, source.environment, model) }
  }
  return { state: await handleTurn(request, source.environment, model) }
}
