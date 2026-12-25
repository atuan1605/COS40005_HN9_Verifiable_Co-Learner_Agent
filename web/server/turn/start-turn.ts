import type { RedrawState, TurnEvent, TurnRequestEvent } from '../../shared/turn'
import { interviewInProgress } from '../interview'
import { handleTurn, streamTurn, studentIdForTurn, type TurnRequest } from './handle-turn'
import type { TurnSource } from './turn-environment'
import { InterviewInProgressError } from './turn-errors'

interface EventNeeds {
  // Whether the event may ask the Teacher or the Co-learner for something. One that never does
  // skips the model settings.
  model: boolean
  // Whether the reply is streamed: always, only to a client that accepts a stream, or never.
  streams: 'always' | 'when_accepted' | 'never'
  // What the event does while the student's Interview is open, when the Teacher writes nothing
  // (ADR 0027). `refused`: it only asks the Teacher, so it is turned away with 409 before anything
  // is stored. `no_reply`: it is recorded as usual and the Teacher says nothing (see handle-turn).
  // `allowed`: the Teacher writes nothing for it anyway.
  interviewing: 'refused' | 'no_reply' | 'allowed'
  // Whether the event still runs when the model cannot be built, as with missing model settings.
  withoutModel?: true
}

// Every event a turn accepts is named here, so a new one cannot be added without deciding both.
const eventNeeds: Record<TurnRequestEvent['event'], EventNeeds> = {
  open: { model: true, streams: 'never', interviewing: 'no_reply' },
  message: { model: true, streams: 'always', interviewing: 'refused' },
  submission: { model: true, streams: 'always', interviewing: 'no_reply' },
  run_finished: { model: true, streams: 'when_accepted', interviewing: 'no_reply' },
  quiz_answer: { model: true, streams: 'when_accepted', interviewing: 'no_reply' },
  idle: { model: true, streams: 'never', interviewing: 'refused' },
  daily_plan: { model: true, streams: 'never', interviewing: 'refused', withoutModel: true },
  select_module: { model: false, streams: 'never', interviewing: 'allowed' },
  preview_module: { model: false, streams: 'never', interviewing: 'allowed' },
  select_exercise: { model: false, streams: 'never', interviewing: 'allowed' },
  dismiss_study_suggestion: { model: false, streams: 'never', interviewing: 'allowed' },
  // Recorded only: no Co-learner is built for it, so its draft is not analysed on this path.
  editor_snapshot: { model: false, streams: 'never', interviewing: 'allowed' },
}

// An event the turn does not know needs nothing: it is refused before any model is called.
const unknownEvent: EventNeeds = { model: false, streams: 'never', interviewing: 'allowed' }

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
  // Refused here, before the reply starts streaming, so it is a plain 409.
  if (needs.interviewing === 'refused') {
    const { interviews, now } = source.environment
    if (await interviewInProgress(interviews, studentId, now?.() ?? new Date())) throw new InterviewInProgressError()
  }
  const model = needs.model
    ? await source.modelFor(studentId).catch((error: unknown) => {
        if (!needs.withoutModel) throw error
        console.error('The language model could not be built, so the event runs without it.', error)
        return undefined
      })
    : undefined
  if (needs.streams === 'always' || (needs.streams === 'when_accepted' && request.acceptsStream)) {
    return { events: streamTurn(request, source.environment, model) }
  }
  return { state: await handleTurn(request, source.environment, model) }
}
