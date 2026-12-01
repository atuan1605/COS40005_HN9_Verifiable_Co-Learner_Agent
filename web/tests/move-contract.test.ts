import { describe, expect, it } from 'vitest'
import { createAgents, proposalSchema, roleTable } from '../server/agents'
import { teacherPlanInstructions } from '../server/agents/prompts'
import type { LanguageModel } from '../server/language-model'
import { createMemoryConversationStore } from '../server/storage/conversation-store'
import { handleTurn } from '../server/turn/handle-turn'

const student = '6f1b0c1e-1111-4111-8111-111111111111'

function parses(proposal: unknown): boolean {
  return proposalSchema.safeParse({ proposal }).success
}

// A language model that replies with fixed JSON per agent and holds it to the schema it is given,
// as the real one does.
function replyingModel(replies: { teacher: unknown, deskmate: unknown }): LanguageModel & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    async proposeMove(instructions, _prompt, schema) {
      calls.push(instructions)
      const reply = instructions.includes('You are the Teacher') ? replies.teacher : replies.deskmate
      return schema.parse({ proposal: reply }).proposal
    },
    async proposeWithTools(instructions, prompt, schema) {
      return { proposal: await this.proposeMove(instructions, prompt, schema), ended: 'proposed' }
    },
    async* streamReply() {
      yield 'A reply.'
    },
  }
}

describe('the move contract', () => {
  it.each(['explain_concept', 'answer_question'])('requires a scope on %s', (type) => {
    expect(parses({ type })).toBe(false)
    expect(parses({ type, scope: 'loops' })).toBe(true)
  })

  it('requires a scope on hint_level_N and explain_mistake', () => {
    expect(parses({ type: 'hint_level_N', level: 1 })).toBe(false)
    expect(parses({ type: 'explain_mistake' })).toBe(false)
    expect(parses({ type: 'explain_mistake', scope: 'loops' })).toBe(true)
  })

  it('cannot carry a misconception id on explain_mistake', () => {
    expect(parses({ type: 'explain_mistake', misconceptionId: 'reset_in_loop', scope: 'loops' })).toBe(false)
  })

  it('cannot propose a plan step for a misconception, whose library is retired', () => {
    expect(parses({ type: 'propose_plan', steps: [{ kind: 'misconception', ref: 'reset_in_loop' }] })).toBe(false)
    expect(parses({ type: 'propose_plan', steps: [{ kind: 'review_mistakes', ref: '' }] })).toBe(true)
  })

  it.each([0, 4, 1.5])('rejects a hint level of %s', (level) => {
    expect(parses({ type: 'hint_level_N', level, scope: 'loops' })).toBe(false)
  })

  it.each([1, 2, 3])('accepts a hint level of %s', (level) => {
    expect(parses({ type: 'hint_level_N', level, scope: 'loops' })).toBe(true)
  })

  it('cannot carry reveal_answer or the VerifyShield\'s own redirect', () => {
    expect(parses({ type: 'reveal_answer' })).toBe(false)
    expect(parses({ type: 'redirect_to_module', scope: 'loops' })).toBe(false)
    expect(roleTable.teacher).not.toContain('reveal_answer')
  })

  it('lists only the Teacher\'s allowed moves in the turn prompt', async () => {
    const model = replyingModel({ teacher: null, deskmate: null })
    await handleTurn({
      sessionStudentId: student,
      body: { event: 'message', text: 'How does a for loop work?' },
    }, createMemoryConversationStore({ [student]: 'An' }), createAgents(model))

    const teacher = model.calls.find(call => call.includes('You are the Teacher'))
    const deskmate = model.calls.find(call => call.includes('Deskmate'))
    const allowed = (instructions: string | undefined) => instructions?.match(/You may propose (?:only )?([^.]*)\./)?.[1]
      ?.split(/,? or |, /)

    expect(allowed(teacher)).toEqual(roleTable.teacher.filter(move => move !== 'propose_plan'))
    expect(deskmate).toBeUndefined()
    expect(teacher).not.toContain('reveal_answer')
  })

  it('asks the Teacher for a plan only in its own plan instructions', async () => {
    const model = replyingModel({ teacher: null, deskmate: null })
    await handleTurn({
      sessionStudentId: student,
      body: { event: 'message', text: 'How does a for loop work?' },
    }, createMemoryConversationStore({ [student]: 'An' }), createAgents(model))

    const teacher = model.calls.find(call => call.includes('You are the Teacher'))
    expect(roleTable.teacher).toContain('propose_plan')
    expect(teacher).not.toContain('propose_plan')
    expect(teacherPlanInstructions).toContain('propose_plan')
    expect(teacherPlanInstructions).not.toContain('explain_concept')
  })
})
