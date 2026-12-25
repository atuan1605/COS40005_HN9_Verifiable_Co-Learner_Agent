import { describe, expect, it, vi } from 'vitest'
import { createFakeAgents } from '../support/fake-agents'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryTurnEnvironment } from '../../server/turn/memory-turn-environment'
import { needsOfEvent, startTurn } from '../../server/turn/start-turn'
import type { TurnModel } from '../../server/turn/turn-environment'

const studentId = '6f1b0c1e-1111-4111-8111-111111111111'

function source() {
  const agents = createFakeAgents({ proposal: { type: 'explain_concept', scope: 'getting_started' }, text: 'A program is a list of instructions.' })
  const modelFor = vi.fn(async (): Promise<TurnModel> => ({ agents, verifyShieldOn: true }))
  const environment = createMemoryTurnEnvironment({ conversations: createMemoryConversationStore({ [studentId]: 'An' }) })
  return { environment, modelFor }
}

describe('startTurn', () => {
  it('reads no model settings for an event that never calls the model', async () => {
    const turn = source()
    for (const body of [
      { event: 'select_module', moduleId: 'getting_started' },
      { event: 'preview_module', moduleId: 'getting_started' },
      { event: 'select_exercise', exerciseId: 'join_words' },
      { event: 'plan_start', moduleId: 'getting_started' },
      { event: 'dismiss_study_suggestion', key: 'none' },
      { event: 'editor_snapshot', moduleId: 'getting_started', exerciseId: 'say_hello', hash: '9b2f7c41', code: '' },
    ]) {
      expect((await startTurn({ sessionStudentId: studentId, body, acceptsStream: true }, turn)).state).toBeDefined()
    }
    expect(turn.modelFor).not.toHaveBeenCalled()
  })

  it('streams a message whatever the client accepts, and a quiz answer only to a client that asks', async () => {
    const turn = source()
    const message = await startTurn({ sessionStudentId: studentId, body: { event: 'message', text: 'What is a program?' }, acceptsStream: false }, turn)
    const events = await Array.fromAsync(message.events!)
    expect(events.at(-1)?.type).toBe('state')
    expect(turn.modelFor).toHaveBeenCalledWith(studentId)

    const answer = { event: 'quiz_answer', moduleId: 'getting_started', questionId: 'print-text', choice: 0 }
    expect((await startTurn({ sessionStudentId: studentId, body: answer, acceptsStream: false }, turn)).state).toBeDefined()
    expect((await startTurn({ sessionStudentId: studentId, body: answer, acceptsStream: true }, turn)).events).toBeDefined()
  })

  it('fails before the first event when the model cannot be loaded', async () => {
    const turn = source()
    turn.modelFor.mockRejectedValue(new Error('No settings.'))
    await expect(startTurn({ sessionStudentId: studentId, body: { event: 'message', text: 'Hi' }, acceptsStream: true }, turn)).rejects.toThrow('No settings.')
  })

  it('asks for nothing for an event it does not know, inherited names included', () => {
    for (const body of [null, 'open', {}, { event: 'toString' }, { event: 'unknown' }]) {
      expect(needsOfEvent(body)).toEqual({ model: false, streams: 'never', interviewing: 'allowed' })
    }
  })
})
