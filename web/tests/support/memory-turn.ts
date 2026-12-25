// Runs the real turn on in-memory stores: each test names the stores it seeds or reads and gets
// `createMemoryTurnEnvironment` defaults for the rest.
import type { Agents } from '../../server/agents'
import type { LearningEvent } from '../../server/co-learner'
import type { ConversationStore } from '../../server/storage/conversation-store'
import * as turn from '../../server/turn/handle-turn'
import { createMemoryTurnEnvironment } from '../../server/turn/memory-turn-environment'
import * as worker from '../../server/turn/process-learning-events'
import type { TurnEnvironment, TurnModel } from '../../server/turn/turn-environment'
import type { RedrawState, TurnEvent } from '../../shared/turn'

export type { TurnRequest } from '../../server/turn/handle-turn'
export type TurnOptions = Partial<TurnEnvironment> & Partial<Omit<TurnModel, 'agents'>>

function memoryTurn(conversations: ConversationStore, agents: Agents | undefined, options: TurnOptions = {}): [TurnEnvironment, TurnModel] {
  const { coLearner, learningEvents, verifyShieldOn = true, ruleSettings, ...stores } = options
  return [createMemoryTurnEnvironment({ ...stores, conversations }), { agents: agents ?? null, coLearner, learningEvents, verifyShieldOn, ruleSettings }]
}

export function handleTurn(request: turn.TurnRequest, conversations: ConversationStore, agents?: Agents, options?: TurnOptions): Promise<RedrawState> {
  return turn.handleTurn(request, ...memoryTurn(conversations, agents, options))
}

export function streamTurn(request: turn.TurnRequest, conversations: ConversationStore, agents?: Agents, options?: TurnOptions): AsyncGenerator<TurnEvent> {
  return turn.streamTurn(request, ...memoryTurn(conversations, agents, options))
}

export function processLearningEvents(
  events: Parameters<typeof worker.processLearningEvents>[0],
  deps: { store: ConversationStore, options: TurnOptions },
): Promise<{ failed: string[] }> {
  const [environment, model] = memoryTurn(deps.store, undefined, deps.options)
  return worker.processLearningEvents(events, { environment, modelFor: async () => model })
}

export function learningEventInterventionEligible(event: LearningEvent, conversations: ConversationStore, options: TurnOptions): Promise<boolean> {
  return worker.learningEventInterventionEligible(event, memoryTurn(conversations, undefined, options)[0])
}
