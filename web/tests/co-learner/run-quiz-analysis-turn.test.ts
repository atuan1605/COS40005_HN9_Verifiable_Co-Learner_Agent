import { expect, it, vi } from 'vitest'
import { createFakeAgents } from '../support/fake-agents'
import { createMemoryActivityLog } from '../../server/activity-recorder'
import type { Move } from '../../server/agents'
import { createCoLearner, type AnalysisModel } from '../../server/co-learner'
import { courseFromSpec, pythonCourseSpec } from '../../server/course'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryCourseStore } from '../../server/storage/course-store'
import type { MistakeAnalysisRun } from '../../server/storage/mistake-analysis-store'
import { createMemoryQuizAnswerStore } from '../../server/storage/quiz-answer-store'
import { createMemoryEvidenceStore } from '../../server/student-model'
import { streamTurn } from '../support/memory-turn'
import { checkMistakeAnalysis } from '../../server/verify-shield'

const studentId = '6f1b0c1e-1111-4111-8111-111111111111'
const moduleId = 'getting_started'
const exerciseId = 'say_hello'
const quizFeedback = 'Consider how Python reads a name without quotes.'
const failedRun = { event: 'run_finished', moduleId, exerciseId, outcome: 'error', errorType: 'NameError', errorMessage: 'A name was not defined.' }
const firstQuiz = { event: 'quiz_answer', firstAnswer: true, moduleId, questionId: 'print-text' }

function setup(proposal: Move | null = { type: 'answer_question', scope: moduleId }) {
  const analysis = vi.fn<AnalysisModel>(async input => ({
    output: {
      mistakes: [{ evidenceRef: input.evidenceRef, errorKind: 'concept', observation: 'Check how the expression treats the given input.', confidence: 'medium' }],
      pattern: 'new', suggestedFocus: 'concept',
    },
    tokens: { input: 25, output: 12 },
  }))
  const agents = createFakeAgents({ proposal, text: 'Look at the result again.' })
  const activity = createMemoryActivityLog()
  const quizAnswers = createMemoryQuizAnswerStore()
  const evidence = createMemoryEvidenceStore(quizAnswers.observationsForStudent)
  const conversation = createMemoryConversationStore({ [studentId]: 'An' })
  const runs: MistakeAnalysisRun[] = []
  const take = vi.fn(async () => true)
  const analysisRuns = { record: async (run: MistakeAnalysisRun) => { runs.push(run) } }
  const coLearner = createCoLearner({ analyse: analysis, analysisRuns })
  const spec = structuredClone(pythonCourseSpec)
  const question = spec.modules[0]?.content?.quiz[0]
  if (!question) throw new Error('Missing quiz fixture')
  question.choiceFeedback = { 0: quizFeedback, 2: 'Check which lines Python ignores.' }
  const courses = createMemoryCourseStore([courseFromSpec(spec)])
  const send = (body: unknown) => Array.fromAsync(streamTurn({ sessionStudentId: studentId, body }, conversation, agents, {
    activity, courses, quizAnswers, evidence, dailyTurns: { take },
    analysisRuns, coLearner,
  }))
  return { send, analysis, agents, runs, take, evidence, activity }
}

it('uses checked activity from a failed Run in the same Teacher turn without creating mastery evidence', async () => {
  const turn = setup({ type: 'explain_mistake', scope: moduleId })
  const body = { ...failedRun, eventId: crypto.randomUUID() }
  const events = await turn.send(body)
  expect(events.slice(0, 2)).toEqual([{ type: 'progress', stage: 'analysing' }, { type: 'progress', stage: 'answering' }])
  expect(turn.analysis.mock.calls[0]?.[0]).toMatchObject({ evidenceRef: body.eventId, source: 'run', error: { type: 'NameError', message: body.errorMessage } })
  expect(turn.runs).toMatchObject([{ source: 'run', evidenceRef: body.eventId, outcome: 'ok' }])
  expect(turn.agents.exchanges[0]?.context).toMatchObject({ learning: { mistakeAnalysis: { pattern: 'new' } } })
  expect(events.at(-1)).toMatchObject({ state: { trace: { agents: [{ verdict: { reasonCode: 'MISTAKE_NOT_SHOWN' } }] } } })
  expect(JSON.stringify(turn.activity.events)).not.toContain(body.errorMessage)
  expect(await turn.evidence.forStudent(studentId)).toHaveLength(0)
  await turn.send(body)
  expect(turn.take).toHaveBeenCalledTimes(1)
  expect(turn.analysis).toHaveBeenCalledTimes(1)
})

it('passes the chosen wrong Quiz answer to the Co-learner and records the right retry as evidence', async () => {
  const turn = setup({ type: 'explain_mistake', scope: moduleId })
  const wrong = { ...firstQuiz, choice: 0 }
  const first = await turn.send(wrong)
  expect(first.slice(0, 2)).toEqual([{ type: 'progress', stage: 'analysing' }, { type: 'progress', stage: 'answering' }])
  expect(turn.analysis.mock.calls[0]?.[0]).toMatchObject({
    source: 'quiz_answer', quiz: { questionId: 'print-text', choice: 0, answer: 'print(Hello)', feedback: quizFeedback },
  })
  expect(turn.runs).toMatchObject([{ source: 'quiz_answer', questionId: 'print-text', outcome: 'ok' }])
  const practice = { event: 'quiz_answer', moduleId, questionId: 'print-text', choice: 1, practiceEventId: crypto.randomUUID() }
  const corrected = await turn.send(practice)
  expect(corrected.at(-1)).toMatchObject({ type: 'state', state: { mistakePattern: 'resolved' } })
  const evidence = await turn.evidence.forStudent(studentId)
  expect(evidence).toMatchObject([
    { kind: 'quiz_answer', questionId: 'print-text', allPassed: false },
    { kind: 'quiz_answer', questionId: 'print-text', allPassed: true },
  ])
  expect(turn.analysis).toHaveBeenCalledTimes(1)
  expect(turn.take).toHaveBeenCalledTimes(1)
  expect((await turn.send(practice)).at(-1)).not.toHaveProperty('state.mistakePattern')
})

it('skips successful Runs, correct first answers and Runs on a different exercise', async () => {
  const turn = setup()
  for (const body of [
    { ...failedRun, outcome: 'completed', eventId: crypto.randomUUID() },
    { ...firstQuiz, choice: 1 },
    { ...failedRun, exerciseId: 'join_words', eventId: crypto.randomUUID() },
  ]) {
    expect(await turn.send(body)).not.toContainEqual({ type: 'progress', stage: 'analysing' })
  }
  expect(turn.runs).toEqual([])
  expect(turn.analysis).not.toHaveBeenCalled()
  expect(turn.take).not.toHaveBeenCalled()
})

it('continues through the normal explanation guard when Run analysis times out', async () => {
  vi.useFakeTimers()
  try {
    const turn = setup({ type: 'explain_mistake', scope: moduleId })
    turn.analysis.mockImplementationOnce(() => new Promise(() => {}))
    const response = turn.send({ ...failedRun, eventId: crypto.randomUUID() })
    await vi.advanceTimersByTimeAsync(5_000)
    const events = await response
    expect(turn.analysis.mock.calls[0]?.[1].aborted).toBe(true)
    expect(turn.runs).toMatchObject([{ source: 'run', outcome: 'timeout', analysis: null }])
    expect(turn.agents.exchanges[0]?.context?.learning.mistakeAnalysis).toBeNull()
    expect(turn.agents.exchanges[0]?.context).toMatchObject({ runOutput: { error: { message: failedRun.errorMessage } } })
    expect(events.at(-1)).toMatchObject({ state: { trace: { agents: [{ verdict: { reasonCode: 'MISTAKE_NOT_SHOWN' } }] } } })
    expect(events.flatMap(event => event.type === 'text' ? [event.delta] : []).join('')).toBe('Look at the result again.')
    expect(turn.take).toHaveBeenCalledTimes(1)
  }
  finally {
    vi.useRealTimers()
  }
})

it('uses the current Quiz choice and its feedback when a wrong practice answer falls back', async () => {
  const turn = setup(null)
  await turn.send({ ...firstQuiz, choice: 0 })
  turn.analysis.mockImplementationOnce(async ({ evidenceRef }) => ({
    output: {
      mistakes: [{ evidenceRef, observation: 'The correct answer is print("Hello").', errorKind: 'concept', confidence: 'high' }],
      pattern: 'new', suggestedFocus: 'concept',
    },
    tokens: { input: 30, output: 9 },
  }))
  const practice = { event: 'quiz_answer', moduleId, questionId: 'print-text', choice: 2, practiceEventId: crypto.randomUUID() }
  const events = await turn.send(practice)
  expect(turn.analysis.mock.calls[1]?.[0]).toMatchObject({
    source: 'quiz_answer', evidenceRef: practice.practiceEventId, quiz: { choice: 2, feedback: 'Check which lines Python ignores.' },
  })
  expect(turn.runs[1]).toMatchObject({ source: 'quiz_answer', outcome: 'blocked', analysis: null })
  expect(turn.agents.exchanges.at(-1)?.context).toMatchObject({ quizAnswer: { choice: 2, chosenAnswer: '# print("Hello")', correct: false } })
  expect(events.filter(event => event.type === 'text')).toEqual([
    { type: 'text', author: 'teacher', delta: expect.stringContaining('Check which lines Python ignores.') },
  ])
  await turn.send(practice)
  expect(turn.take).toHaveBeenCalledTimes(2)
  expect(turn.analysis).toHaveBeenCalledTimes(2)
  // The first answer and the wrong retry.
  expect(await turn.evidence.forStudent(studentId)).toHaveLength(2)
})

it('shows Run-specific guidance when analysis is unavailable and the Teacher has no move', async () => {
  const turn = setup(null)
  turn.analysis.mockResolvedValueOnce({ output: null, tokens: { input: null, output: null } })
  const events = await turn.send({ ...failedRun, eventId: crypto.randomUUID() })
  expect(events.filter(event => event.type === 'text')).toEqual([
    { type: 'text', author: 'teacher', delta: expect.stringContaining('the error shown for this Run') },
  ])
  expect(turn.runs).toMatchObject([{ outcome: 'blocked', analysis: null }])
  expect(turn.take).toHaveBeenCalledTimes(1)
})

it('continues to the Teacher with the stored Quiz grade and chosen answer if activity cannot be saved', async () => {
  const turn = setup()
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    vi.spyOn(turn.activity, 'record').mockRejectedValueOnce(new Error('Activity unavailable'))
    const events = await turn.send({ ...firstQuiz, choice: 0 })
    expect(events).not.toContainEqual({ type: 'progress', stage: 'analysing' })
    expect(turn.agents.exchanges[0]?.context).toMatchObject({ quizAnswer: { chosenAnswer: 'print(Hello)', feedback: quizFeedback } })
    expect(turn.analysis).not.toHaveBeenCalled()
    expect(turn.take).toHaveBeenCalledTimes(1)
    expect(await turn.evidence.forStudent(studentId)).toMatchObject([{ allPassed: false }])
  }
  finally {
    error.mockRestore()
  }
})

it('shows Run guidance without charging when its diagnostic activity times out', async () => {
  vi.useFakeTimers()
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    const turn = setup()
    const record = vi.spyOn(turn.activity, 'record').mockImplementationOnce(() => new Promise(() => {}))
    const pending = turn.send({ ...failedRun, eventId: crypto.randomUUID() })
    await vi.advanceTimersByTimeAsync(1_000)
    const events = await pending
    expect(record.mock.calls[0]?.[1]?.aborted).toBe(true)
    expect(events.at(-1)).toMatchObject({ state: { notice: expect.stringContaining('the error shown for this Run') } })
    expect(turn.analysis).not.toHaveBeenCalled()
    expect(turn.take).not.toHaveBeenCalled()
  }
  finally {
    error.mockRestore()
    vi.useRealTimers()
  }
})

it.each(['The condition expects Yes here.', 'Option B matches the condition.'])('filters a Quiz solution from a diagnostic observation', (observation) => {
  const id = 'quiz-event'
  const result = checkMistakeAnalysis({
    mistakes: [{ evidenceRef: id, observation, errorKind: 'concept', confidence: 'high' }],
    pattern: 'new',
    suggestedFocus: 'concept',
  }, {
    studentId, courseId: 'intro_python', moduleId, exerciseId, questionId: 'example',
    evidence: { source: 'quiz_answer', id, studentId, courseId: 'intro_python', moduleId, questionId: 'example', choice: 0, correct: false },
    referenceSolution: '',
    quizAnswer: { text: 'Yes', index: 1 },
  })
  expect(result).toMatchObject({ decision: 'block', analysis: null })
})
