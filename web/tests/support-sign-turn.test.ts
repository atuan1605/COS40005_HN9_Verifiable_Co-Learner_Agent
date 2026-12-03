import { describe, expect, it } from 'vitest'
import { createFakeAgents, type FakeAgentScript } from './fake-agents'
import { createMemoryActivityLog } from '../server/activity-recorder'
import { courseFromSpec, pythonCourseSpec } from '../server/course'
import { createFakeSandbox } from '../server/sandbox'
import { createMemoryCourseStore } from '../server/storage/course-store'
import { createMemoryConversationStore } from '../server/storage/conversation-store'
import { createMemoryDecisionLogStore } from '../server/storage/decision-log'
import { createMemoryLearningPlanStore } from '../server/storage/learning-plan-store'
import { createMemoryQuizAnswerStore } from '../server/storage/quiz-answer-store'
import { createMemorySubmissionStore } from '../server/storage/submission-store'
import { createMemoryEvidenceStore } from '../server/student-model'
import type { TeacherContext } from '../server/agents'
import { handleTurn } from '../server/turn/handle-turn'

// Spec 06: after a Quiet period the Teacher may check in on a Support sign. These
// cases drive the turn handler's idle event over records with no learning plan, so
// the only sign there can be is a run of verified failures.
const student = '6f1b0c1e-4444-4444-8444-444444444444'
const failing = [{ name: 'greeting for An', passed: false, expected: 'Hello, An', actual: '' }]
const passing = [{ name: 'greeting for An', passed: true, expected: 'Hello, An', actual: 'Hello, An' }]
const offer: FakeAgentScript<TeacherContext> = { proposal: { type: 'continue_plan' }, text: 'Want to look at it together?' }

function world(script: FakeAgentScript<TeacherContext> = offer, extra: object = {}) {
  let results = failing
  const stores = {
    plans: createMemoryLearningPlanStore(),
    activity: createMemoryActivityLog(),
    decisions: createMemoryDecisionLogStore(),
    quizAnswers: createMemoryQuizAnswerStore(),
    submissions: createMemorySubmissionStore(),
    evidence: createMemoryEvidenceStore(),
    sandbox: createFakeSandbox(() => ({ outcome: 'checked', results })),
    ...extra,
  }
  const agents = createFakeAgents(script)
  const conversation = createMemoryConversationStore({ [student]: 'An' })
  const turn = (body: object) => handleTurn({ sessionStudentId: student, body }, conversation, agents, stores)
  const submit = async (times: number, outcome: 'fail' | 'pass' = 'fail') => {
    results = outcome === 'fail' ? failing : passing
    for (let index = 0; index < times; index++) {
      await turn({ event: 'submission', code: `print(${index})`, results })
    }
  }
  // Anything but going quiet ends a Quiet period, so the next idle may check in again.
  const stir = () => stores.activity.record({ studentId: student, courseId: 'intro_python', type: 'code_run', payload: { exerciseId: 'say_hello' } })
  const checkIns = async () => (await stores.activity.forStudent(student)).filter(event => event.type === 'idle_check_in')
  const idleProposals = () => agents.exchanges.filter(exchange => exchange.phase === 'propose' && (exchange.context as TeacherContext).supportSign)
  return { ...stores, agents, turn, submit, stir, checkIns, idleProposals }
}

describe('a check-in on a run of verified failures', () => {
  it('offers help after three failed submissions in a row and a quiet period', async () => {
    const { turn, submit, checkIns, idleProposals } = world()
    await submit(3)
    const state = await turn({ event: 'idle' })

    expect(state.conversation.at(-1)).toMatchObject({ author: 'teacher', approvedMove: 'continue_plan', text: 'Want to look at it together?' })
    expect(idleProposals()).toHaveLength(1)
    expect((idleProposals()[0]!.context as TeacherContext).supportSign).toMatchObject({ kind: 'failure_run', exerciseId: 'say_hello', failures: 3 })
    expect((await checkIns()).map(event => event.payload)).toEqual([
      expect.objectContaining({ sign: { kind: 'failure_run', exerciseId: 'say_hello' }, outcome: 'delivered' }),
    ])
  })

  it('says nothing when the student is quiet with fewer failures', async () => {
    const { turn, submit, checkIns } = world()
    await submit(2)
    const before = await turn({ event: 'open' })
    const state = await turn({ event: 'idle' })

    expect(state.conversation).toEqual(before.conversation)
    expect(await checkIns()).toEqual([])
  })

  it('never counts failed runs', async () => {
    const { turn, activity, checkIns } = world()
    for (let index = 0; index < 4; index++) {
      await activity.record({ studentId: student, courseId: 'intro_python', type: 'run_finished', payload: { exerciseId: 'say_hello', outcome: 'failed' } })
    }
    await turn({ event: 'idle' })

    expect(await checkIns()).toEqual([])
  })

  it('clears the run when the exercise is passed', async () => {
    const { turn, submit, checkIns } = world()
    await submit(3)
    await submit(1, 'pass')
    await turn({ event: 'idle' })

    expect(await checkIns()).toEqual([])
  })

  it('uses a sign once, and needs a new run of failures for the next', async () => {
    const { turn, submit, stir, checkIns } = world()
    await submit(3)
    await turn({ event: 'idle' })
    await stir()
    await turn({ event: 'idle' })
    expect(await checkIns()).toHaveLength(1)

    await submit(3)
    await turn({ event: 'idle' })
    expect(await checkIns()).toHaveLength(2)
  })

  it('uses the sign when the Teacher chooses silence', async () => {
    const { turn, submit, stir, checkIns } = world({ proposal: null, text: '' })
    await submit(3)
    const before = await turn({ event: 'open' })
    const state = await turn({ event: 'idle' })
    await stir()
    await turn({ event: 'idle' })

    expect(state.conversation).toEqual(before.conversation)
    expect((await checkIns()).map(event => event.payload)).toEqual([
      expect.objectContaining({ sign: { kind: 'failure_run', exerciseId: 'say_hello' }, outcome: 'silent' }),
    ])
  })

  it('turns a hint into a check-in on an idle turn', async () => {
    const { turn, submit, decisions } = world({ proposal: { type: 'hint_level_N', level: 1 }, text: 'Shall we look at it?' })
    await submit(3)
    const state = await turn({ event: 'idle' })

    expect(state.conversation.at(-1)).toMatchObject({ author: 'teacher', approvedMove: 'continue_plan' })
    expect((await decisions.list({ studentId: student }))[0]).toMatchObject({
      proposedMove: 'hint_level_1',
      verdict: 'downgrade',
      ruledMove: 'continue_plan',
    })
  })
  it('follows the failure threshold the course spec sets', async () => {
    const courses = createMemoryCourseStore([courseFromSpec({ ...pythonCourseSpec, failuresBeforeRevision: 2 })])
    const { turn, submit, checkIns } = world(offer, { courses })
    await submit(2)
    await turn({ event: 'idle' })

    expect(await checkIns()).toHaveLength(1)
  })

  it('shows the fixed message when the check-in cannot be released', async () => {
    const { turn, submit } = world({ ...offer, fail: 'render' })
    await submit(3)
    const state = await turn({ event: 'idle' })

    expect(state.conversation.at(-1)).toMatchObject({ text: 'The Teacher could not answer just now. Please try again.' })
  })
})
