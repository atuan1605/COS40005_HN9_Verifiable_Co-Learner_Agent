import { expect, it, vi } from 'vitest'
import { createFakeAgents } from '../support/fake-agents'
import { handleAgentRuns } from '../../server/admin/agent-runs'
import { createMemoryInterviewUsageLog } from '../../server/storage/interview-usage-log'
import { createMemoryAssistantUsageLog } from '../../server/storage/assistant-usage-log'
import { createMemoryActivityLog } from '../../server/activity-recorder'
import { createCoLearner, type AnalysisModel } from '../../server/co-learner'
import { courseFromSpec, pythonCourseSpec } from '../../server/course'
import { createFakeSandbox } from '../../server/sandbox'
import { createMemoryCoLearnerRunLog } from '../../server/storage/co-learner-run-log'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryCourseStore } from '../../server/storage/course-store'
import { createMemoryDailyTurnAllowance, dailyCoLearnerCallLimit, dailyProposingTurnLimit } from '../../server/storage/daily-turn-allowance'
import { createMemoryDecisionLogStore } from '../../server/storage/decision-log'
import type { MistakeAnalysisRun, MistakeAnalysisStore } from '../../server/storage/mistake-analysis-store'
import { createMemoryTeacherRunLog } from '../../server/storage/teacher-run-log'
import { createMemorySubmissionStore } from '../../server/storage/submission-store'
import { handleTurn, streamTurn, type TurnOptions } from '../support/memory-turn'

const studentId = '6f1b0c1e-1111-4111-8111-111111111111'
const dailyTurnNotice = `You have used your ${dailyProposingTurnLimit} turns for today. The Teacher agent will answer again tomorrow.`
const failedTest = { name: 'greeting for An', passed: false, expected: 'Hello, An', actual: 'An' }

function backgroundSubmission(analyse: AnalysisModel) {
  const runs: MistakeAnalysisRun[] = []
  const afterReply: (() => Promise<void>)[] = []
  const decisions = createMemoryDecisionLogStore()
  const submissions = createMemorySubmissionStore()
  const analysisRuns: MistakeAnalysisStore = { async record(run) { runs.push(run) } }
  const agents = createFakeAgents({ proposal: { type: 'explain_mistake', scope: 'getting_started' }, text: 'Check the greeting.' })
  const coLearner = createCoLearner({ analyse, analysisRuns, submissions })
  const state = handleTurn({
    sessionStudentId: studentId,
    body: { event: 'submission', code: 'def hello(name):\n    return name', results: [failedTest] },
  }, createMemoryConversationStore({ [studentId]: 'An' }), agents, {
    sandbox: createFakeSandbox({ outcome: 'checked', results: [failedTest] }),
    submissions,
    analysisRuns,
    coLearner,
    decisions,
    dailyTurns: { take: async () => false },
    coLearnerAllowance: { take: async () => true },
    deferAfterReply: work => { afterReply.push(work) },
  })
  return { state, agents, runs, afterReply, decisions, analyse }
}

it('returns the Teacher allowance notice without waiting, then logs the Co-learner analysis', async () => {
  const analyse = vi.fn<AnalysisModel>(async ({ evidenceRef }) => ({
    output: {
      mistakes: [{ evidenceRef, errorKind: 'logic', observation: 'The greeting omits the expected opening words.', confidence: 'high' }],
      pattern: 'new', suggestedFocus: 'concept',
    },
    tokens: { input: 100, output: 23 },
  }))
  const turn = backgroundSubmission(analyse)

  const state = await turn.state
  expect(state.notice).toBe(dailyTurnNotice)
  expect(analyse).not.toHaveBeenCalled()
  expect(turn.agents.exchanges).toEqual([])
  expect(turn.runs).toEqual([])

  await turn.afterReply[0]!()
  expect(analyse).toHaveBeenCalledTimes(1)
  expect(turn.runs).toEqual([expect.objectContaining({
    source: 'submission', outcome: 'ok', tokens: { input: 100, output: 23 },
  })])
  expect((await turn.decisions.list()).filter(decision => decision.agent === 'co_learner')).toHaveLength(1)
})

it('analyses a chat message that contains the student\'s work when the Teacher does not reply', async () => {
  const code = 'Here is my code:\n```python\nprint(Hello)\n```'
  const runs: MistakeAnalysisRun[] = []
  const afterReply: (() => Promise<void>)[] = []
  const analyse = vi.fn<AnalysisModel>(async ({ evidenceRef }) => ({
    output: {
      mistakes: [{ evidenceRef, observation: 'The name is used where literal text is expected.', errorKind: 'concept', confidence: 'medium' }],
      pattern: 'new', suggestedFocus: 'concept',
    },
    tokens: { input: 20, output: 12 },
  }))
  const analysisRuns: MistakeAnalysisStore = { async record(run) { runs.push(run) } }
  const agents = createFakeAgents({ proposal: null })
  const coLearner = createCoLearner({ analyse, analysisRuns })
  await handleTurn({
    sessionStudentId: studentId,
    body: { event: 'message', text: code },
  }, createMemoryConversationStore({ [studentId]: 'An' }), agents, {
    analysisRuns,
    coLearner,
    dailyTurns: { take: async () => true },
    coLearnerAllowance: { take: async () => true },
    deferAfterReply: work => { afterReply.push(work) },
  })

  expect(agents.exchanges.filter(exchange => exchange.phase === 'render')).toEqual([])
  expect(analyse).not.toHaveBeenCalled()
  await afterReply[0]!()
  expect(analyse).toHaveBeenCalledTimes(1)
  expect(runs).toEqual([expect.objectContaining({ source: 'student_message', outcome: 'ok' })])
})

it('gives fixed guidance and makes no model call when the Co-learner allowance is used up and the Teacher has no move', async () => {
  const feedback = 'Check which words appear before the name.'
  const analyse = vi.fn<AnalysisModel>()
  const runs: MistakeAnalysisRun[] = []
  const spec = structuredClone(pythonCourseSpec)
  const exercise = spec.modules[0]?.content?.exercises[0]
  if (!exercise) throw new Error('Missing fixture exercise')
  exercise.tests[0].feedback = feedback
  const agents = createFakeAgents({ proposal: null })
  const submissions = createMemorySubmissionStore()
  const analysisRuns: MistakeAnalysisStore = { async record(run) { runs.push(run) } }
  const coLearner = createCoLearner({ analyse, analysisRuns, submissions })
  const events = await Array.fromAsync(handleSubmissionStream(agents, coLearner, analysisRuns, submissions, spec, {
    dailyTurns: { take: async () => true },
    coLearnerAllowance: { take: async () => false },
  }))

  expect(analyse).not.toHaveBeenCalled()
  expect(runs).toEqual([])
  expect(agents.exchanges[0]?.context.learning).toMatchObject({ analysisUnavailable: true, mistakeAnalysis: null })
  expect(events.filter(event => event.type === 'text')).toEqual([
    { type: 'text', author: 'teacher', delta: expect.stringContaining(feedback) },
  ])
  expect(events.filter(event => event.type === 'text')[0]).toMatchObject({
    delta: expect.stringContaining('Start with the first failed check.'),
  })
})

it('refuses a second analysis of the same evidence without another run or decision', async () => {
  const runs: MistakeAnalysisRun[] = []
  const recorded = new Set<string>()
  const afterReply: (() => Promise<void>)[] = []
  const decisions = createMemoryDecisionLogStore()
  const analyse = vi.fn<AnalysisModel>(async ({ evidenceRef }) => ({
    output: {
      mistakes: [{ evidenceRef, errorKind: 'logic', observation: 'The greeting omits the expected opening words.', confidence: 'high' }],
      pattern: null, suggestedFocus: 'none',
    },
    tokens: { input: 10, output: 4 },
  }))
  const submissions = createMemorySubmissionStore()
  const analysisRuns: MistakeAnalysisStore = {
    async record(run) {
      const key = `${run.studentId}\0${run.courseId}\0${run.source}\0${run.evidenceRef}`
      if (recorded.has(key)) return 'duplicate'
      recorded.add(key)
      runs.push(run)
    },
  }
  const coLearner = createCoLearner({ analyse, analysisRuns, submissions })
  await handleTurn({
    sessionStudentId: studentId,
    body: { event: 'submission', code: 'def hello(name):\n    return name', results: [failedTest] },
  }, createMemoryConversationStore({ [studentId]: 'An' }), createFakeAgents({ proposal: null }), {
    sandbox: createFakeSandbox({ outcome: 'checked', results: [failedTest] }),
    submissions,
    analysisRuns,
    coLearner,
    decisions,
    dailyTurns: { take: async () => false },
    coLearnerAllowance: { take: async () => true },
    deferAfterReply: work => { afterReply.push(work) },
  })

  await afterReply[0]!()
  await afterReply[0]!()
  expect(runs).toHaveLength(1)
  expect((await decisions.list()).filter(decision => decision.agent === 'co_learner')).toHaveLength(1)
})

it('gives the Teacher a repeated analysis without a second run, decision or fixed guidance', async () => {
  const decisions = createMemoryDecisionLogStore()
  const agents = createFakeAgents({ proposal: null })
  const submissions = createMemorySubmissionStore()
  const analyse = vi.fn<AnalysisModel>(async ({ evidenceRef }) => ({
    output: {
      mistakes: [{ evidenceRef, errorKind: 'logic', observation: 'The greeting omits the expected opening words.', confidence: 'high' }],
      pattern: 'new', suggestedFocus: 'concept',
    },
    tokens: { input: 8, output: 4 },
  }))
  const analysisRuns: MistakeAnalysisStore = { async record() { return 'duplicate' } }
  const events = await Array.fromAsync(streamTurn({
    sessionStudentId: studentId,
    body: { event: 'submission', code: 'def hello(name):\n    return name', results: [failedTest] },
  }, createMemoryConversationStore({ [studentId]: 'An' }), agents, {
    sandbox: createFakeSandbox({ outcome: 'checked', results: [failedTest] }),
    submissions,
    analysisRuns,
    coLearner: createCoLearner({ analyse, analysisRuns, submissions }),
    decisions,
    dailyTurns: { take: async () => true },
    coLearnerAllowance: { take: async () => true },
  }))

  expect(agents.exchanges[0]?.context.learning.mistakeAnalysis).toMatchObject({
    mistakes: [{ observation: 'The greeting omits the expected opening words.' }],
  })
  expect(events.filter(event => event.type === 'text')).toEqual([])
  expect((await decisions.list()).filter(decision => decision.agent === 'co_learner')).toEqual([])
})

it('analyses a failed Run and a wrong Quiz answer after the Teacher allowance notice', async () => {
  const analyse = vi.fn<AnalysisModel>(async input => ({
    output: {
      mistakes: [{ evidenceRef: input.evidenceRef, errorKind: 'concept', observation: 'Check how the expression treats the given input.', confidence: 'medium' }],
      pattern: 'new', suggestedFocus: 'concept',
    },
    tokens: { input: 25, output: 12 },
  }))
  const runs: MistakeAnalysisRun[] = []
  const afterReply: (() => Promise<void>)[] = []
  const analysisRuns: MistakeAnalysisStore = { async record(run) { runs.push(run) } }
  const coLearner = createCoLearner({ analyse, analysisRuns })
  const activity = createMemoryActivityLog()
  const send = (body: unknown) => handleTurn({ sessionStudentId: studentId, body }, createMemoryConversationStore({ [studentId]: 'An' }), createFakeAgents({ proposal: null }), {
    activity, analysisRuns, coLearner,
    dailyTurns: { take: async () => false },
    coLearnerAllowance: { take: async () => true },
    deferAfterReply: work => { afterReply.push(work) },
  })

  const eventId = crypto.randomUUID()
  const runState = await send({
    event: 'run_finished', moduleId: 'getting_started', exerciseId: 'say_hello', outcome: 'error',
    errorType: 'NameError', errorMessage: 'A name was not defined.', eventId,
  })
  expect(runState.notice).toBe(dailyTurnNotice)
  expect(analyse).not.toHaveBeenCalled()
  await afterReply[0]!()
  expect(runs[0]).toMatchObject({ source: 'run', evidenceRef: eventId, outcome: 'ok' })

  const quizState = await send({
    event: 'quiz_answer', firstAnswer: true, moduleId: 'getting_started', questionId: 'print-text', choice: 0,
  })
  expect(quizState.notice).toBe(dailyTurnNotice)
  await afterReply[1]!()
  expect(runs[1]).toMatchObject({ source: 'quiz_answer', questionId: 'print-text', outcome: 'ok' })
})

it('analyses chat work after the allowance notice when the Teacher cannot propose', async () => {
  const code = 'Here is my code:\n```python\nprint(Hello)\n```'
  const runs: MistakeAnalysisRun[] = []
  const afterReply: (() => Promise<void>)[] = []
  const analyse = vi.fn<AnalysisModel>(async ({ evidenceRef }) => ({
    output: {
      mistakes: [{ evidenceRef, observation: 'The name is used where literal text is expected.', errorKind: 'concept', confidence: 'medium' }],
      pattern: 'new', suggestedFocus: 'concept',
    },
    tokens: { input: 20, output: 12 },
  }))
  const analysisRuns: MistakeAnalysisStore = { async record(run) { runs.push(run) } }
  const state = await handleTurn({
    sessionStudentId: studentId, body: { event: 'message', text: code },
  }, createMemoryConversationStore({ [studentId]: 'An' }), createFakeAgents({ proposal: null }), {
    analysisRuns,
    coLearner: createCoLearner({ analyse, analysisRuns }),
    dailyTurns: { take: async () => false },
    coLearnerAllowance: { take: async () => true },
    deferAfterReply: work => { afterReply.push(work) },
  })

  expect(state.notice).toBe(dailyTurnNotice)
  expect(analyse).not.toHaveBeenCalled()
  await afterReply[0]!()
  expect(runs).toEqual([expect.objectContaining({ source: 'student_message', outcome: 'ok' })])
})

it('stays silent, as it does today, when the Co-learner limit is 0 and the Teacher does not propose', async () => {
  const analyse = vi.fn<AnalysisModel>()
  const afterReply: (() => Promise<void>)[] = []
  const agents = createFakeAgents({ proposal: { type: 'explain_mistake', scope: 'getting_started' }, text: 'Check the greeting.' })
  const submissions = createMemorySubmissionStore()
  const analysisRuns: MistakeAnalysisStore = { async record() {} }
  const state = await handleTurn({
    sessionStudentId: studentId,
    body: { event: 'submission', code: 'def hello(name):\n    return name', results: [failedTest] },
  }, createMemoryConversationStore({ [studentId]: 'An' }), agents, {
    sandbox: createFakeSandbox({ outcome: 'checked', results: [failedTest] }),
    submissions,
    analysisRuns,
    coLearner: createCoLearner({ analyse, analysisRuns, submissions }),
    dailyTurns: { take: async () => false },
    coLearnerAllowance: createMemoryDailyTurnAllowance(0),
    deferAfterReply: work => { afterReply.push(work) },
  })

  expect(state.notice).toBe(dailyTurnNotice)
  expect(analyse).not.toHaveBeenCalled()
  expect(agents.exchanges).toEqual([])
  await afterReply[0]!()
  expect(analyse).not.toHaveBeenCalled()
})

it('returns the Teacher allowance notice when the Co-learner allowance cannot be reserved', async () => {
  const analyse = vi.fn<AnalysisModel>()
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const afterReply: (() => Promise<void>)[] = []
  try {
    const submissions = createMemorySubmissionStore()
    const analysisRuns: MistakeAnalysisStore = { async record() {} }
    const state = await handleTurn({
      sessionStudentId: studentId,
      body: { event: 'submission', code: 'def hello(name):\n    return name', results: [failedTest] },
    }, createMemoryConversationStore({ [studentId]: 'An' }), createFakeAgents({ proposal: null }), {
      sandbox: createFakeSandbox({ outcome: 'checked', results: [failedTest] }),
      submissions,
      analysisRuns,
      coLearner: createCoLearner({ analyse, analysisRuns, submissions }),
      dailyTurns: { take: async () => false },
      coLearnerAllowance: { take: async () => { throw new Error('allowance down') } },
      deferAfterReply: work => { afterReply.push(work) },
    })

    expect(state.notice).toBe(dailyTurnNotice)
    expect(analyse).not.toHaveBeenCalled()
    await afterReply[0]!()
    expect(analyse).not.toHaveBeenCalled()
  }
  finally {
    error.mockRestore()
  }
})

it('allows 100 Co-learner calls in a day and none when the limit is 0', async () => {
  const day = '2026-12-03'
  const allowance = createMemoryDailyTurnAllowance(dailyCoLearnerCallLimit)
  for (let call = 0; call < dailyCoLearnerCallLimit; call++) {
    expect(await allowance.take(studentId, day)).toBe(true)
  }
  expect(await allowance.take(studentId, day)).toBe(false)
  expect(await allowance.take(studentId, '2026-12-04')).toBe(true)
  expect(await createMemoryDailyTurnAllowance(0).take(studentId, day)).toBe(false)
})

it('still logs the analysis check when the move check is switched off', async () => {
  const decisions = createMemoryDecisionLogStore()
  const submissions = createMemorySubmissionStore()
  const analyse = vi.fn<AnalysisModel>(async ({ evidenceRef }) => ({
    output: {
      mistakes: [{ evidenceRef, errorKind: 'logic', observation: 'The greeting omits the expected opening words.', confidence: 'high' }],
      pattern: 'new', suggestedFocus: 'concept',
    },
    tokens: { input: 8, output: 4 },
  }))
  const analysisRuns: MistakeAnalysisStore = { async record() {} }
  await handleTurn({
    sessionStudentId: studentId,
    body: { event: 'submission', code: 'def hello(name):\n    return name', results: [failedTest] },
  }, createMemoryConversationStore({ [studentId]: 'An' }), createFakeAgents({
    proposal: { type: 'explain_mistake', scope: 'getting_started' }, text: 'Check the greeting.',
  }), {
    sandbox: createFakeSandbox({ outcome: 'checked', results: [failedTest] }),
    submissions,
    analysisRuns,
    coLearner: createCoLearner({ analyse, analysisRuns, submissions }),
    decisions,
    verifyShieldOn: false,
    dailyTurns: { take: async () => true },
    coLearnerAllowance: { take: async () => true },
  })

  const recorded = await decisions.list()
  expect(recorded.find(decision => decision.agent === 'co_learner')).toMatchObject({
    verifyShieldOn: false,
    verdict: 'allow',
    ruleChecks: expect.arrayContaining([expect.objectContaining({ ruleId: 'analysis_observations', passed: true })]),
  })
  expect(recorded.find(decision => decision.agent === 'teacher')).toMatchObject({
    verifyShieldOn: false,
    reasonCode: 'VERIFYSHIELD_OFF',
  })
})

it('keeps the five-second deadline when analysis runs after the notice', async () => {
  vi.useFakeTimers()
  try {
    const analyse = vi.fn<AnalysisModel>(() => new Promise(() => {}))
    const turn = backgroundSubmission(analyse)
    await turn.state
    expect(analyse).not.toHaveBeenCalled()
    const background = turn.afterReply[0]!()
    await vi.advanceTimersByTimeAsync(4_999)
    expect(analyse.mock.calls[0]?.[1].aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await background
    expect(analyse.mock.calls[0]?.[1].aborted).toBe(true)
    expect(turn.runs).toEqual([expect.objectContaining({ outcome: 'timeout', modelMs: 5000, analysis: null })])
    expect((await turn.decisions.list()).filter(decision => decision.agent === 'co_learner')).toEqual([])
  }
  finally {
    vi.useRealTimers()
  }
})

it('reports a background Co-learner run on the Agents page like any other run', async () => {
  const analyse = vi.fn<AnalysisModel>(async ({ evidenceRef }) => ({
    output: {
      mistakes: [{ evidenceRef, errorKind: 'logic', observation: 'The greeting omits the expected opening words.', confidence: 'high' }],
      pattern: 'new', suggestedFocus: 'concept',
    },
    tokens: { input: 100, output: 23 },
    raw: '{"kept":true}',
  }))
  const turn = backgroundSubmission(analyse)
  await turn.state
  await turn.afterReply[0]!()
  const run = turn.runs[0]
  if (!run) throw new Error('Missing background run')

  const response = await handleAgentRuns({
    email: 'owner@example.com', adminEmails: 'owner@example.com',
    teacherRuns: createMemoryTeacherRunLog(), courses: createMemoryCourseStore(), interviews: createMemoryInterviewUsageLog(), assistantUsage: createMemoryAssistantUsageLog(),
    coLearnerRuns: createMemoryCoLearnerRunLog([{
      turnId: run.turnId, courseId: run.courseId, source: run.source, moduleId: run.moduleId,
      startedAt: run.startedAt, modelMs: run.modelMs, verificationMs: run.verificationMs,
      tokens: run.tokens, outcome: run.outcome, verdict: run.verdict, rawOutput: run.rawOutput,
    }]),
    now: () => new Date('2026-12-04T00:00:00.000Z'),
  })

  expect(response.coLearnerRuns.runs).toEqual([expect.objectContaining({
    source: 'submission', outcome: 'ok', rawOutput: '{"kept":true}', tokens: { input: 100, output: 23 },
  })])
  expect(response.coLearnerRuns.runs[0]).not.toHaveProperty('studentId')
  expect(response.coLearnerRuns.totals.allTime).toMatchObject({ runs: 1, inputTokens: 100, outputTokens: 23 })
})

function handleSubmissionStream(
  agents: ReturnType<typeof createFakeAgents>,
  coLearner: ReturnType<typeof createCoLearner>,
  analysisRuns: MistakeAnalysisStore,
  submissions: ReturnType<typeof createMemorySubmissionStore>,
  spec: typeof pythonCourseSpec,
  options: TurnOptions,
) {
  return streamTurn({
    sessionStudentId: studentId,
    body: { event: 'submission', code: 'def hello(name):\n    return name', results: [failedTest] },
  }, createMemoryConversationStore({ [studentId]: 'An' }), agents, {
    sandbox: createFakeSandbox({ outcome: 'checked', results: [failedTest] }),
    submissions,
    courses: createMemoryCourseStore([courseFromSpec(spec)]),
    analysisRuns,
    coLearner,
    ...options,
  })
}
