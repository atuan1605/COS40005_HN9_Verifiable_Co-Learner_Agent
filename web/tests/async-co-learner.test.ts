import { describe, expect, it, vi } from 'vitest'
import { createFakeAgents } from './fake-agents'
import { createCoLearner, createMemoryEventQueue, type AnalysisModel, type LearningEvent } from '../server/co-learner'
import { courseFromSpec, pythonCourseSpec } from '../server/course'
import { createFakeSandbox } from '../server/sandbox'
import { createMemoryConversationStore } from '../server/storage/conversation-store'
import { createMemoryCourseStore } from '../server/storage/course-store'
import { createMemoryDecisionLogStore } from '../server/storage/decision-log'
import type { MistakeAnalysisRun, MistakeAnalysisStore } from '../server/storage/mistake-analysis-store'
import { createMemorySubmissionStore } from '../server/storage/submission-store'
import { streamTurn, type TurnOptions } from '../server/turn/handle-turn'
import { processLearningEvents } from '../server/turn/process-learning-events'
import { learningEventInterventionEligible } from '../server/turn/handle-turn'
import { createMemoryActivityLog } from '../server/activity-recorder'
import { handleAdmin } from '../server/admin/handle-admin'
import { createMemoryModelSettingsStore } from '../server/storage/model-settings-store'

const studentId = '6f1b0c1e-1111-4111-8111-111111111111'
const otherStudentId = '6f1b0c1e-2222-4222-8222-222222222222'
const moduleId = 'getting_started'
const failedTest = { name: 'greeting for An', passed: false, expected: 'Hello, An', actual: 'An' }
const draft = 'def hello(name):\n    return name'
const chatCode = 'Here is my code:\n```python\nprint(Hello)\n```'
const observation = 'The greeting omits the expected opening words.'

// One student's world: stores shared by the turn and the worker, as Supabase is in production.
function world(queue = createMemoryEventQueue()) {
  const runs: MistakeAnalysisRun[] = []
  // A test sets this to make the run store fail for some runs, as when Postgres is down.
  const failing = { run: (_run: MistakeAnalysisRun) => false }
  const analysisRuns: MistakeAnalysisStore = {
    // The unique key on (student, course, source, evidence), as the table has it.
    async record(run) {
      if (failing.run(run)) throw new Error('storage is down')
      if (runs.some(row => row.studentId === run.studentId && row.courseId === run.courseId && row.source === run.source && row.evidenceRef === run.evidenceRef)) return 'duplicate'
      runs.push(run)
    },
    async runFor(student, course, source, evidenceRef) {
      const run = runs.find(row => row.studentId === student && row.courseId === course && row.source === source && row.evidenceRef === evidenceRef)
      return run ? { analysis: run.analysis } : null
    },
  }
  const analyse = vi.fn<AnalysisModel>(async ({ evidenceRef }) => ({
    output: { mistakes: [{ evidenceRef, errorKind: 'logic', observation, confidence: 'high' }], pattern: 'new', suggestedFocus: 'concept' },
    tokens: { input: 10, output: 5 },
  }))
  const submissions = createMemorySubmissionStore()
  const decisions = createMemoryDecisionLogStore()
  const afterReply: (() => Promise<void>)[] = []
  const conversation = createMemoryConversationStore({ [studentId]: 'An', [otherStudentId]: 'Binh' })
  const options: TurnOptions = {
    sandbox: createFakeSandbox({ outcome: 'checked', results: [failedTest] }),
    submissions,
    courses: createMemoryCourseStore([courseFromSpec(pythonCourseSpec)]),
    analysisRuns,
    decisions,
    activity: createMemoryActivityLog(),
    coLearner: createCoLearner({ analyse, analysisRuns, submissions }),
    deferAfterReply: (work) => { afterReply.push(work) },
    // Only the tests about the bounded wait wait; they set it back to 3 s.
    pendingEvidenceWaitMs: 0,
  }
  const agents = createFakeAgents({ proposal: { type: 'explain_mistake', scope: moduleId }, text: 'Check the beginning of the greeting.' })
  const turn = (body: unknown, extra: Partial<TurnOptions> = {}, student = studentId) =>
    Array.fromAsync(streamTurn({ sessionStudentId: student, body }, conversation, agents, { ...options, ...extra }))
  const submit = (extra: Partial<TurnOptions> = {}, student = studentId) =>
    turn({ event: 'submission', code: draft, results: [failedTest] }, extra, student)
  const chat = (extra: Partial<TurnOptions> = {}) =>
    turn({ event: 'message', text: chatCode, clientMessageId: crypto.randomUUID() }, extra)
  const work = () => processLearningEvents(
    queue.sent.splice(0).map(event => ({ messageId: event.id, body: event })),
    { store: conversation, options },
  )
  return { queue, runs, failing, analyse, decisions, afterReply, agents, submit, chat, work, submissions, analysisRuns, conversation, options }
}

// A run with the parts that differ between two runs of the same evidence taken out.
function comparable(run: MistakeAnalysisRun) {
  const { startedAt, modelMs, verificationMs, turnId, ...rest } = run
  return rest
}

describe('the Asynchronous Co-learner switch', () => {
  it('sends a failed Submission as one Learning event and analyses nothing in the turn', async () => {
    const turn = world()
    const events = await turn.submit({ learningEvents: turn.queue })

    expect(turn.analyse).not.toHaveBeenCalled()
    expect(turn.runs).toEqual([])
    expect(events.filter(event => event.type === 'progress').map(event => event.stage)).not.toContain('analysing')
    expect(events.some(event => event.type === 'text' && event.author === 'teacher')).toBe(true)
    expect(turn.queue.sent).toEqual([expect.objectContaining({ kind: 'evidence', studentId, moduleId, schemaVersion: 1 })])
  })

  it('sends a chat message as one Learning event after the reply', async () => {
    const turn = world()
    await turn.chat({ learningEvents: turn.queue })
    for (const work of turn.afterReply) await work()

    expect(turn.analyse).not.toHaveBeenCalled()
    expect(turn.queue.sent).toEqual([expect.objectContaining({ kind: 'message', studentId, moduleId })])
  })

  it('analyses in the turn when the event cannot be sent', async () => {
    const turn = world()
    const failing = createMemoryEventQueue({ fail: true })
    await turn.submit({ learningEvents: failing })
    await turn.chat({ learningEvents: failing })
    for (const work of turn.afterReply) await work()

    expect(turn.analyse).toHaveBeenCalledTimes(2)
    expect(turn.runs.map(run => run.source)).toEqual(['submission', 'student_message'])
  })

  it('queues references only, never the code or the message', async () => {
    const turn = world()
    await turn.submit({ learningEvents: turn.queue })
    await turn.chat({ learningEvents: turn.queue })
    for (const work of turn.afterReply) await work()

    expect(turn.queue.sent).toHaveLength(2)
    const queued = JSON.stringify(turn.queue.sent)
    expect(queued).not.toContain('return name')
    expect(queued).not.toContain('print(Hello)')
    expect(queued).not.toContain('Here is my code')
    for (const event of turn.queue.sent) {
      expect(Object.keys(event).sort()).toEqual(['courseId', 'createdAt', 'evidenceRef', 'exerciseId', 'id', 'kind', 'moduleId', 'schemaVersion', 'stateVersion', 'studentId', 'turnId'])
    }
  })
})

describe('processLearningEvents', () => {
  it('writes the same run and decision as the analysis in the turn', async () => {
    const queued = world()
    await queued.submit({ learningEvents: queued.queue })
    await queued.chat({ learningEvents: queued.queue })
    for (const work of queued.afterReply) await work()
    expect(await queued.work()).toEqual({ failed: [] })

    const synchronous = world()
    await synchronous.submit()
    await synchronous.chat()
    for (const work of synchronous.afterReply) await work()

    const strip = (runs: MistakeAnalysisRun[]) => runs.map(comparable).map(({ evidenceRef, evidenceAt, analysis, rawOutput, ...rest }) => rest)
      .sort((a, b) => a.source.localeCompare(b.source))
    expect(strip(queued.runs)).toEqual(strip(synchronous.runs))
    expect(queued.runs.map(run => run.outcome)).toEqual(['ok', 'ok'])
    const ruled = async (turn: ReturnType<typeof world>) => (await turn.decisions.list({})).filter(row => row.agent === 'co_learner')
      .map(row => ({ verdict: row.verdict, ruledMove: row.ruledMove, ruleId: row.ruleId, moduleId: row.moduleId }))
      .sort((a, b) => a.ruleId.localeCompare(b.ruleId))
    expect(await ruled(queued)).toEqual(await ruled(synchronous))
    expect(await ruled(queued)).toHaveLength(2)
  })

  it('reports an unknown schema version and a failing event without holding up the others', async () => {
    const turn = world()
    await turn.submit({ learningEvents: turn.queue })
    const good = turn.queue.sent[0]!
    const unknown: LearningEvent = { ...good, id: crypto.randomUUID(), schemaVersion: 2 }
    const missing: LearningEvent = { ...good, id: crypto.randomUUID(), kind: 'message', evidenceRef: crypto.randomUUID() }
    turn.queue.sent.push(unknown, missing)

    expect(await turn.work()).toEqual({ failed: [unknown.id, missing.id] })
    expect(turn.runs).toEqual([expect.objectContaining({ source: 'submission', outcome: 'ok' })])
  })
})

describe('safe Learning event delivery', () => {
  async function queuedWork() {
    const turn = world()
    await turn.submit({ learningEvents: turn.queue })
    await turn.chat({ learningEvents: turn.queue })
    for (const work of turn.afterReply) await work()
    const [evidence, message] = turn.queue.sent
    if (!evidence || !message) throw new Error('Both events should be queued.')
    return { turn, evidence, message }
  }
  const coLearnerDecisions = async (turn: ReturnType<typeof world>) =>
    (await turn.decisions.list({})).filter(row => row.agent === 'co_learner')

  it('writes one run and one decision per evidence for duplicate and out-of-order deliveries', async () => {
    const { turn, evidence, message } = await queuedWork()
    // A redelivery in the same batch, newest first, then the same events again later.
    turn.queue.sent.splice(0, turn.queue.sent.length, message, evidence, { ...evidence })
    expect(await turn.work()).toEqual({ failed: [] })
    turn.queue.sent.push(evidence, message)
    expect(await turn.work()).toEqual({ failed: [] })

    expect(turn.runs.map(run => run.source).sort()).toEqual(['student_message', 'submission'])
    expect(await coLearnerDecisions(turn)).toHaveLength(2)
  })

  it('reports a storage failure so SQS delivers that event again, without redelivering the others', async () => {
    const { turn, message } = await queuedWork()
    turn.failing.run = run => run.source === 'student_message'
    expect(await turn.work()).toEqual({ failed: [message.id] })
    expect(turn.runs.map(run => run.source)).toEqual(['submission'])
    expect(await coLearnerDecisions(turn)).toHaveLength(1)

    turn.failing.run = () => false
    turn.queue.sent.push(message)
    expect(await turn.work()).toEqual({ failed: [] })
    expect(turn.runs.map(run => run.source).sort()).toEqual(['student_message', 'submission'])
    expect(await coLearnerDecisions(turn)).toHaveLength(2)
  })

  it('records a model timeout or a blocked analysis as an outcome and does not ask for redelivery', async () => {
    const { turn } = await queuedWork()
    turn.analyse.mockImplementation(async () => ({ output: { mistakes: [], pattern: 'new', suggestedFocus: 'concept' }, tokens: { input: 1, output: 1 } }))
    expect(await turn.work()).toEqual({ failed: [] })
    expect(turn.runs.map(run => run.outcome)).toEqual(['blocked', 'blocked'])
  })

  it('keeps students apart: an event naming another student submission analyses nothing and is set aside', async () => {
    const { turn, evidence } = await queuedWork()
    const forged = { ...evidence, id: crypto.randomUUID(), studentId: otherStudentId }
    turn.queue.sent.splice(0, turn.queue.sent.length, forged)
    // The submission store refuses a reader who does not own the row, so the event fails and, after
    // three receives, rests in the dead-letter queue for the administrator.
    expect(await turn.work()).toEqual({ failed: [forged.id] })
    expect(turn.analyse).not.toHaveBeenCalled()
    expect(turn.runs).toEqual([])
    expect(await coLearnerDecisions(turn)).toEqual([])
  })
})

describe('the Learning event queue on the admin page', () => {
  const request = (body: unknown, learningEvents?: ReturnType<typeof createMemoryEventQueue>) => ({
    email: 'owner@example.com', adminEmails: 'owner@example.com',
    env: { provider: 'real', apiKey: '', baseUrl: 'https://api.deepseek.com', modelName: 'deepseek-flash' },
    store: createMemoryModelSettingsStore(), learningEvents, body,
  })

  it('shows depth, oldest age and dead letters, and sends dead events back', async () => {
    const queue = createMemoryEventQueue()
    const event = (createdAt: string): LearningEvent => ({
      id: crypto.randomUUID(), kind: 'evidence', studentId, courseId: 'intro_python', moduleId, exerciseId: 'say_hello',
      evidenceRef: crypto.randomUUID(), turnId: crypto.randomUUID(), stateVersion: null, schemaVersion: 1, createdAt,
    })
    await queue.send(event(new Date(Date.now() - 120_000).toISOString()))
    queue.dead.push(event(new Date().toISOString()))

    const read = await handleAdmin(request({ event: 'learningEventQueue' }, queue))
    expect(read.learningEventQueue).toMatchObject({ depth: 1, deadLetters: 1 })
    expect(read.learningEventQueue?.oldestAgeSeconds).toBeGreaterThanOrEqual(119)

    const redriven = await handleAdmin(request({ event: 'redriveLearningEvents' }, queue))
    expect(redriven.learningEventQueue).toMatchObject({ depth: 2, deadLetters: 0 })
  })

  it('says so when no queue is configured, and reads nothing otherwise', async () => {
    expect((await handleAdmin(request({ event: 'learningEventQueue' }))).learningEventQueueMessage).toBe('No Learning event queue is configured.')
    await expect(handleAdmin(request({ event: 'redriveLearningEvents' }))).rejects.toThrow('No Learning event queue is configured.')
    expect((await handleAdmin(request({ event: 'read' }, createMemoryEventQueue()))).learningEventQueue).toBeNull()
  })
})

describe('the Teacher waits at most 3 s for pending verified evidence', () => {
  const proposed = (turn: ReturnType<typeof world>) => turn.agents.exchanges.findLast(exchange => exchange.phase === 'propose')?.context
  const failedSubmission = (turn: ReturnType<typeof world>, student = studentId, module = moduleId) => turn.submissions.record({
    studentId: student, moduleId: module, exerciseId: 'say_hello', code: draft, results: [failedTest], outcome: 'failed', message: null,
  })

  it('gives the Teacher the analysis when the worker finishes within 3 s', async () => {
    const turn = world()
    const send = turn.queue.send.bind(turn.queue)
    turn.queue.send = async (event) => {
      await send(event)
      setTimeout(() => void turn.work(), 50)
    }
    const started = Date.now()
    await turn.submit({ learningEvents: turn.queue, pendingEvidenceWaitMs: 3_000 })

    expect(Date.now() - started).toBeLessThan(2_500)
    expect(proposed(turn)).toMatchObject({ learning: { mistakeAnalysis: { mistakes: [{ observation }] } } })
  })

  it('answers from the current Learning context when the worker takes longer than 3 s', async () => {
    const turn = world()
    const started = Date.now()
    await turn.submit({ learningEvents: turn.queue, pendingEvidenceWaitMs: 3_000 })

    expect(Date.now() - started).toBeGreaterThanOrEqual(2_900)
    expect(turn.analyse).not.toHaveBeenCalled()
    expect(proposed(turn)?.learning.mistakeAnalysis ?? null).toBeNull()
    expect(proposed(turn)?.learning.analysisUnavailable).toBe(false)
  }, 10_000)

  it('waits in a chat turn for this module pending Submission, and only as long as it takes', async () => {
    const turn = world()
    const pending = await failedSubmission(turn)
    setTimeout(() => void turn.analysisRuns.record({ ...({} as MistakeAnalysisRun), studentId, courseId: 'intro_python', source: 'submission', evidenceRef: pending.id }, AbortSignal.timeout(1_000)), 300)
    const started = Date.now()
    await turn.chat({ learningEvents: turn.queue, pendingEvidenceWaitMs: 3_000 })

    const took = Date.now() - started
    expect(took).toBeGreaterThanOrEqual(250)
    expect(took).toBeLessThan(2_500)
  })

  it('is never delayed by another student or another module with a pending Submission, or with the switch off', async () => {
    const turn = world()
    await failedSubmission(turn, otherStudentId)
    await failedSubmission(turn, studentId, 'variables')
    const started = Date.now()
    await turn.chat({ learningEvents: turn.queue, pendingEvidenceWaitMs: 3_000 })
    await failedSubmission(turn)
    await turn.chat()

    expect(Date.now() - started).toBeLessThan(1_500)
  })
})

describe('re-checking intervention eligibility before delivering from a Learning event', () => {
  // Three failed Submissions make a failure run, the Support sign a check-in would offer.
  async function eligibleSituation() {
    const turn = world()
    for (let i = 0; i < 3; i += 1) await turn.submit()
    // The worker runs at once, so the turn's bounded wait ends straight away.
    const send = turn.queue.send.bind(turn.queue)
    let event!: LearningEvent
    turn.queue.send = async (sent) => {
      event = sent
      await send(sent)
      await turn.work()
    }
    await turn.submit({ learningEvents: turn.queue, pendingEvidenceWaitMs: 3_000 })
    const eligible = () => learningEventInterventionEligible(event, turn.conversation, turn.options)
    const checkIn = () => turn.options.activity!.record({
      studentId, courseId: 'intro_python', type: 'idle_check_in', payload: { moduleId, exerciseId: 'say_hello', outcome: 'delivered' },
    })
    return { turn, event, eligible, checkIn }
  }

  it('delivers a still-eligible intervention as today', async () => {
    const { eligible } = await eligibleSituation()
    expect(await eligible()).toBe(true)
  })

  it('drops it once the student has asked something since the event', async () => {
    const { turn, eligible } = await eligibleSituation()
    await new Promise(resolve => setTimeout(resolve, 5))
    await turn.chat()
    expect(await eligible()).toBe(false)
  })

  it('never delivers twice for the same situation, nor from an older event that arrives late', async () => {
    const { turn, event, eligible, checkIn } = await eligibleSituation()
    await new Promise(resolve => setTimeout(resolve, 5))
    await checkIn()
    expect(await eligible()).toBe(false)
    const older = { ...event, id: crypto.randomUUID(), createdAt: new Date(Date.parse(event.createdAt) - 60_000).toISOString() }
    expect(await learningEventInterventionEligible(older, turn.conversation, turn.options)).toBe(false)
  })

  it('drops it when the situation no longer gives a Support sign', async () => {
    const turn = world()
    await turn.submit({ learningEvents: turn.queue, pendingEvidenceWaitMs: 3_000 })
    expect(await learningEventInterventionEligible(turn.queue.sent[0]!, turn.conversation, turn.options)).toBe(false)
  })
})
