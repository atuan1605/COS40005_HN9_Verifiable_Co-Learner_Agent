import { describe, expect, it, vi } from 'vitest'
import { createCoLearner } from '../../server/co-learner'
import { createAgents } from '../../server/agents'
import { pythonCourse } from '../../server/course'
import { createFakeLanguageModel, type FakeLanguageModelScript } from '../../server/language-model'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryDecisionLogStore } from '../../server/storage/decision-log'
import { createMemoryQuizAnswerStore } from '../../server/storage/quiz-answer-store'
import { createMemoryEvidenceStore, createMemoryMasteryStore, createMemoryUnlockStore } from '../../server/student-model'
import { handleTurn, type TurnOptions } from '../support/memory-turn'

// The Teacher looks mastery up with the get_student_mastery tool rather than reading it in its
// prompt. These turns run the real agents on the fake language model, scripted to call the tool.
const student = '6f1b0c1e-1111-4111-8111-111111111111'
const lookUp = { toolCalls: [{ name: 'get_student_mastery', input: {} }] }
const explain = { proposal: { type: 'explain_concept', scope: 'getting_started' } }

async function turn(script: FakeLanguageModelScript, withCoLearner = false) {
  const model = createFakeLanguageModel(script)
  const mastery = createMemoryMasteryStore()
  await mastery.save(student, pythonCourse.modules.map(module => ({
    moduleId: module.id,
    mastery: 0.42,
    passedExercise: false,
    everMastered: false,
  })))
  const quizAnswers = createMemoryQuizAnswerStore()
  const coLearner = createCoLearner({ analyse: async () => { throw new Error('No analysis expected') }, analysisRuns: { record: async () => {} } })
  const readMastery = vi.spyOn(coLearner, 'readMastery')
  const options: TurnOptions = {
    coLearner: withCoLearner ? coLearner : undefined,
    mastery,
    quizAnswers,
    evidence: createMemoryEvidenceStore(quizAnswers.observationsForStudent),
    unlocks: createMemoryUnlockStore(),
    decisions: createMemoryDecisionLogStore(),
  }
  const store = createMemoryConversationStore({ [student]: 'An' })
  await handleTurn({ sessionStudentId: student, body: { event: 'open' } }, store, undefined, options)
  const state = await handleTurn({
    sessionStudentId: student,
    body: { event: 'message', text: 'How close am I?' },
  }, store, createAgents(model), options)
  return { model, state, readMastery, decisions: await options.decisions!.list({ studentId: student }) }
}

describe('the get_student_mastery tool', () => {
  it('reads through the configured Co-learner with the same output and decision trace', async () => {
    const script = { steps: [lookUp, explain], replies: ['A loop repeats.'] }
    const configured = await turn(script, true)
    const unconfigured = await turn(script)

    expect(configured.readMastery).toHaveBeenCalledOnce()
    expect(configured.readMastery.mock.calls[0]?.[0]).toMatchObject({
      studentId: student, courseId: pythonCourse.id, moduleId: 'getting_started',
    })
    expect(configured.model.toolResults).toEqual(unconfigured.model.toolResults)
    expect(configured.decisions[0]?.toolTrace).toEqual(unconfigured.decisions[0]?.toolTrace)
    expect(configured.state.workingArea).toEqual(unconfigured.state.workingArea)
    expect(configured.state.courseRoadmap).toEqual(unconfigured.state.courseRoadmap)
    expect(configured.state.progress).toEqual(unconfigured.state.progress)
  })

  it('gives the Teacher each module\'s stored mastery, the threshold and the maximum of 1.0', async () => {
    const { model } = await turn({ steps: [lookUp, explain], replies: ['A loop repeats.'] })

    const result = model.toolResults[0]
    expect(result?.name).toBe('get_student_mastery')
    expect(result?.output).toMatchObject({ masteryThreshold: pythonCourse.masteryThreshold, maximum: 1 })
    const modules = (result?.output as { modules: unknown[] }).modules
    expect(modules).toHaveLength(pythonCourse.modules.length)
    expect(modules[0]).toEqual({ id: 'getting_started', name: pythonCourse.modules[0]!.name, state: 'open', mastery: 0.42 })
  })

  it('keeps mastery out of the Teacher\'s prompt', async () => {
    const { model } = await turn({ steps: [explain], replies: ['A loop repeats.'] })

    const proposeCall = model.calls.find(call => call.operation === 'proposeWithTools')!
    expect(proposeCall.prompt).not.toMatch(/mastery/i)
    expect(proposeCall.maxSteps).toBe(3)
  })

  it('records the tool calls on the decision, and the VerifyShield rules on the final move as before', async () => {
    const { decisions } = await turn({ steps: [lookUp, explain], replies: ['A loop repeats.'] })

    expect(decisions).toHaveLength(1)
    expect(decisions[0]).toMatchObject({ agent: 'teacher', outcome: 'ruled', proposedMove: 'explain_concept', verdict: 'allow' })
    expect(decisions[0]!.toolTrace).toEqual([
      { name: 'get_student_mastery', input: {}, summary: expect.stringContaining(`threshold ${pythonCourse.masteryThreshold}; getting_started 0.42; `) },
    ])
  })

  it('says nothing when the Teacher reaches 3 steps, and records that it did', async () => {
    const { decisions, state } = await turn({ steps: [lookUp, lookUp, lookUp] })

    expect(state.conversation.some(message => message.author === 'teacher' && message.text === 'A loop repeats.')).toBe(false)
    expect(decisions).toHaveLength(1)
    expect(decisions[0]).toMatchObject({ agent: 'teacher', outcome: 'step_cap', proposedMove: 'none', verdict: null, ruledMove: null, ruleId: null, reasonCode: null })
    expect(decisions[0]!.ruleChecks).toBeUndefined()
    expect(decisions[0]!.toolTrace).toHaveLength(3)
  })

  it('stays quiet without recording a step cap when the model stops before 3 steps', async () => {
    const { decisions, state } = await turn({ steps: [lookUp, { stop: true }] })

    expect(state.conversation.some(message => message.author === 'teacher' && message.text === 'A loop repeats.')).toBe(false)
    expect(decisions).toEqual([])
  })
})
