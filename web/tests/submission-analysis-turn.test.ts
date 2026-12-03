import { describe, expect, it, vi } from 'vitest'
import { createFakeAgents } from './fake-agents'

import type { Move } from '../server/agents'
import { createCoLearner, type AnalysisModel } from '../server/co-learner'
import { createFakeSandbox } from '../server/sandbox'
import { createMemoryConversationStore } from '../server/storage/conversation-store'
import { createMemorySubmissionStore } from '../server/storage/submission-store'
import { streamTurn } from '../server/turn/handle-turn'
import { checkMistakeAnalysis } from '../server/verify-shield'
import type { MistakeAnalysisRun } from '../server/storage/mistake-analysis-store'
import { courseFromSpec, pythonCourseSpec } from '../server/course'
import { createMemoryCourseStore } from '../server/storage/course-store'
import type { MistakeAnalysisStore } from '../server/storage/mistake-analysis-store'

const studentId = '6f1b0c1e-1111-4111-8111-111111111111'
const failedTest = { name: 'greeting for An', passed: false, expected: 'Hello, An', actual: 'An' }
const safeObservation = 'The greeting omits the expected opening words.'
const feedback = 'Check which words appear before the name.'

function diagnosis(evidenceRef: string, observation = safeObservation) {
  return { evidenceRef, errorKind: 'logic', observation, confidence: 'high' }
}

function runSubmission(analyse: AnalysisModel, overrides: Parameters<typeof streamTurn>[3] = {}, proposal: Move | null = { type: 'explain_mistake', scope: 'getting_started' }) {
  const runs: MistakeAnalysisRun[] = []
  const record = vi.fn(async (run: MistakeAnalysisRun) => { runs.push(run) })
  const take = vi.fn(async () => true)
  const agents = createFakeAgents({ proposal, text: 'Check the beginning of the greeting.' })
  const submissions = createMemorySubmissionStore()
  const analysisRuns: MistakeAnalysisStore = { record }
  const spec = structuredClone(pythonCourseSpec)
  const exercise = spec.modules[0]?.content?.exercises[0]
  if (!exercise) throw new Error('Missing fixture exercise')
  exercise.tests[0].feedback = feedback
  exercise.tests[1].feedback = 'Feedback for a different check.'
  const options = {
    sandbox: createFakeSandbox({ outcome: 'checked', results: [failedTest] }),
    submissions,
    courses: createMemoryCourseStore([courseFromSpec(spec)]),
    analysisRuns, dailyTurns: { take }, ...overrides,
  }
  const coLearner = createCoLearner({ analyse, analysisRuns: options.analysisRuns!, submissions: options.submissions })
  const events = Array.fromAsync(streamTurn({ sessionStudentId: studentId, body: {
    event: 'submission', code: 'def hello(name):\n    return name', results: [failedTest],
  } }, createMemoryConversationStore({ [studentId]: 'An' }), agents, { ...options, coLearner }))
  return { events, agents, runs, record, take }
}

describe('Co-learner analysis in a submission turn', () => {
  it('streams checking and analysing, passes a checked observation to the Teacher, and charges once', async () => {
    const analyse = vi.fn<AnalysisModel>(async ({ evidenceRef }) => ({
      output: { mistakes: [diagnosis(evidenceRef)], pattern: 'new', suggestedFocus: 'concept' },
      tokens: { input: 100, output: 23 },
    }))
    const { events: stream, agents, record, take } = runSubmission(analyse)
    const events = await stream

    expect(events.slice(0, 3)).toEqual([
      { type: 'progress', stage: 'testing' },
      { type: 'progress', stage: 'analysing' },
      { type: 'progress', stage: 'answering' },
    ])
    expect(events.filter(event => event.type === 'text').map(event => event.author)).toContain('teacher')
    expect(JSON.stringify(events)).not.toContain(safeObservation)
    const context = agents.exchanges.find(exchange => exchange.phase === 'propose')?.context
    expect(context).toMatchObject({
      learning: { mistakeAnalysis: { mistakes: [{ observation: safeObservation }], suggestedFocus: 'concept' } },
    })
    expect(context).not.toHaveProperty('learningPattern')
    expect(context).not.toHaveProperty('mistakeAnalysis')
    expect(context).not.toHaveProperty('answeredQuiz')
    expect(analyse).toHaveBeenCalledTimes(1)
    expect(analyse.mock.calls[0]?.[0]).toMatchObject({
      source: 'submission',
      failedTests: [{ name: failedTest.name, expected: failedTest.expected, actual: failedTest.actual, feedback }],
    })
    expect(take).toHaveBeenCalledTimes(1)
    expect(record).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ outcome: 'ok', tokens: { input: 100, output: 23 } }), expect.any(AbortSignal))
  })

  it('trims observations with unrelated evidence or solution code before logging or advising the Teacher', async () => {
    const turn = runSubmission(async ({ evidenceRef }) => ({
      output: { mistakes: [diagnosis(evidenceRef), diagnosis('different-reference'), diagnosis(evidenceRef, "The expression 'Hello, ' + name is the greeting.")],
        pattern: 'recurring', suggestedFocus: 'strategy' },
      tokens: { input: 38, output: 72 },
    }))
    await turn.events
    expect(turn.runs[0]).toMatchObject({ verdict: 'trim', outcome: 'ok', analysis: {
      mistakes: [{ observation: safeObservation }], pattern: null, suggestedFocus: 'none',
    } })
    expect(turn.agents.exchanges.find(exchange => exchange.phase === 'propose')?.context).toMatchObject({ learning: { mistakeAnalysis: turn.runs[0]?.analysis } })
  })

  it.each([
    ['invalid output', { mistakes: 'unknown' }],
    ['blocked evidence', { mistakes: [diagnosis('different-reference')], pattern: null, suggestedFocus: 'none' }],
  ])('falls back to the checked test and feedback on %s', async (_name, output) => {
    const turn = runSubmission(async () => ({ output, tokens: { input: 38, output: 20 } }))
    const events = await turn.events
    expect(events.some(event => event.type === 'text' && event.author === 'teacher')).toBe(true)
    expect(JSON.stringify(events)).not.toMatch(/different-reference|blocked evidence|invalid output/)
    const context = turn.agents.exchanges.find(exchange => exchange.phase === 'propose')?.context
    expect(context?.learning.mistakeAnalysis).toBeNull()
    expect(context).toMatchObject({ submission: { results: [failedTest] }, exercise: { tests: expect.arrayContaining([expect.objectContaining({ feedback })]) } })
    expect(turn.runs).toEqual([expect.objectContaining({ outcome: 'blocked', verdict: 'block', analysis: null })])
    expect(turn.take).toHaveBeenCalledTimes(1)
  })

  it('aborts after five seconds and continues with the Teacher', async () => {
    vi.useFakeTimers()
    try {
      const analyse = vi.fn<AnalysisModel>(() => new Promise(() => {}))
      const turn = runSubmission(analyse)
      await vi.advanceTimersByTimeAsync(4_999)
      expect(analyse.mock.calls[0]?.[1].aborted).toBe(false)
      expect(turn.agents.exchanges).toHaveLength(0)
      await vi.advanceTimersByTimeAsync(1)
      const events = await turn.events
      expect(analyse.mock.calls[0]?.[1].aborted).toBe(true)
      expect(events.some(event => event.type === 'text' && event.author === 'teacher')).toBe(true)
      expect(turn.runs).toEqual([expect.objectContaining({ modelMs: 5000, outcome: 'timeout', analysis: null })])
      expect(turn.take).toHaveBeenCalledTimes(1)
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('bypasses a passing submission and does no analysis after the daily limit', async () => {
    const analyse = vi.fn<AnalysisModel>()
    const passed = runSubmission(analyse, { sandbox: createFakeSandbox({ outcome: 'checked', results: [{ ...failedTest, passed: true }] }) })
    const limited = runSubmission(analyse, { dailyTurns: { take: async () => false } })
    for (const turn of [passed, limited]) {
      expect(await turn.events).not.toContainEqual({ type: 'progress', stage: 'analysing' })
      expect(turn.runs).toHaveLength(0)
    }
    expect(analyse).not.toHaveBeenCalled()
  })

  it('continues even if the analysis run cannot be stored promptly', async () => {
    vi.useFakeTimers()
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const record = vi.fn<MistakeAnalysisStore['record']>(() => new Promise(() => {}))
      const turn = runSubmission(async () => ({ output: null, tokens: { input: null, output: null } }), { analysisRuns: { record } })
      await vi.advanceTimersByTimeAsync(1_000)
      expect(record.mock.calls[0]?.[1].aborted).toBe(true)
      expect((await turn.events).some(event => event.type === 'text' && event.author === 'teacher')).toBe(true)
    }
    finally {
      error.mockRestore()
      vi.useRealTimers()
    }
  })

  it('fails the turn when the learning pattern cannot be read', async () => {
    const broken = createMemorySubmissionStore()
    broken.forStudent = async () => { throw new Error('learning records unavailable') }
    const turn = runSubmission(async () => ({ output: null, tokens: { input: null, output: null } }), { submissions: broken })

    await expect(turn.events).rejects.toThrow('learning records unavailable')
  })

  it('streams checked feedback when analysis is blocked and the Teacher proposes no move', async () => {
    const turn = runSubmission(async () => ({ output: null, tokens: { input: null, output: null } }), {}, null)
    const events = await turn.events
    expect(events.filter(event => event.type === 'text')).toEqual([
      { type: 'text', author: 'teacher', delta: expect.stringContaining(feedback) },
    ])
    expect(turn.take).toHaveBeenCalledTimes(1)
  })

  it('blocks evidence from another student, even if a diagnosis references its real id', () => {
    const verdict = checkMistakeAnalysis({ mistakes: [diagnosis('checked-submission')], pattern: 'new', suggestedFocus: 'concept' }, {
      studentId, moduleId: 'getting_started', exerciseId: 'say_hello', referenceSolution: '',
      evidence: { id: 'checked-submission', studentId: 'other-student', moduleId: 'getting_started', exerciseId: 'say_hello', outcome: 'failed', results: [failedTest] },
    })
    expect(verdict).toMatchObject({ decision: 'block', analysis: null })
  })
})
