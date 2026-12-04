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
  const analysisRuns: MistakeAnalysisStore = {
    // The unique key on (student, course, source, evidence), as the table has it.
    async record(run) {
      if (runs.some(row => row.studentId === run.studentId && row.courseId === run.courseId && row.source === run.source && row.evidenceRef === run.evidenceRef)) return 'duplicate'
      runs.push(run)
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
    coLearner: createCoLearner({ analyse, analysisRuns, submissions }),
    deferAfterReply: (work) => { afterReply.push(work) },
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
  return { queue, runs, analyse, decisions, afterReply, agents, submit, chat, work }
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
