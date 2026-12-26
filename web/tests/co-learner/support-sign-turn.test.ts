import { describe, expect, it } from 'vitest'
import { createFakeAgents, type FakeAgentScript } from '../support/fake-agents'
import { createMemoryActivityLog } from '../../server/activity-recorder'
import { courseFromSpec, pythonCourseSpec } from '../../server/course'
import { createFakeSandbox } from '../../server/sandbox'
import { createMemoryCourseStore } from '../../server/storage/course-store'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryDailyPlanStore } from '../../server/storage/daily-plan-store'
import { createMemoryDecisionLogStore } from '../../server/storage/decision-log'
import { createMemoryProfileStore } from '../../server/storage/profile-store'
import { createMemoryQuizAnswerStore } from '../../server/storage/quiz-answer-store'
import { createMemorySubmissionStore } from '../../server/storage/submission-store'
import { createMemoryEvidenceStore } from '../../server/student-model'
import type { MistakeAnalysisStore, MistakeRecordRow } from '../../server/storage/mistake-analysis-store'
import { checkInReport, learningContextWithRecords } from '../../server/co-learner'
import type { TeacherContext } from '../../server/agents'
import { handleTurn } from '../support/memory-turn'

// Spec 06: after a Quiet period the Teacher may check in on a Support sign. These
// cases drive the turn handler's idle event over the student's verified records.
const student = '6f1b0c1e-4444-4444-8444-444444444444'
const failing = [{ name: 'greeting for An', passed: false, expected: 'Hello, An', actual: '' }]
const passing = [{ name: 'greeting for An', passed: true, expected: 'Hello, An', actual: 'Hello, An' }]
const offer: FakeAgentScript<TeacherContext> = { proposal: { type: 'continue_plan' }, text: 'Want to look at it together?' }

function world(script: FakeAgentScript<TeacherContext> = offer, extra: object = {}) {
  let results = failing
  const stores = {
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
    // A run of failures counts only those strictly after the sign was last used, to the millisecond.
    await new Promise(resolve => setTimeout(resolve, 2))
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

    expect(state.conversation.at(-1)).toMatchObject({ text: 'The Teacher agent could not answer just now. Please try again.' })
  })
})

// Spec 06 / ticket 526: an unresolved Recurring mistake with verified standing in the current
// module is a Support sign. The check-in is dropped (recorded stale) if the state moved before
// release, and the report counts how often a delivered check-in was acted on.
const recurringModule = 'getting_started'

function mistakeRow(id: string, overrides: Partial<MistakeRecordRow> = {}): MistakeRecordRow {
  return {
    id,
    studentId: student,
    courseId: 'intro_python',
    source: 'submission',
    moduleId: recurringModule,
    exerciseId: 'say_hello',
    questionId: null,
    evidenceRef: id,
    errorKind: 'logic',
    recordedAt: '2026-04-01T00:00:00.000Z',
    ...overrides,
  }
}

function mistakeStore(rows: MistakeRecordRow[]): MistakeAnalysisStore {
  return {
    async record() {},
    async mistakeRecords() { return rows.map(row => ({ ...row })) },
  }
}

const verifiedLogic = [
  mistakeRow('r1'),
  mistakeRow('r2', { recordedAt: '2026-04-02T00:00:00.000Z' }),
]

describe('a check-in on a verified Recurring mistake', () => {
  it('offers help for a verified Recurring mistake in the current module', async () => {
    const { turn, checkIns, idleProposals } = world(offer, { analysisRuns: mistakeStore(verifiedLogic) })
    const state = await turn({ event: 'idle' })

    expect(state.conversation.at(-1)).toMatchObject({ author: 'teacher', approvedMove: 'continue_plan' })
    expect((idleProposals()[0]!.context as TeacherContext).supportSign).toMatchObject({
      kind: 'recurring_mistake', moduleId: recurringModule, errorKind: 'logic',
    })
    expect((await checkIns()).map(event => event.payload)).toEqual([
      expect.objectContaining({
        sign: { kind: 'recurring_mistake', moduleId: recurringModule, errorKind: 'logic' },
        outcome: 'delivered',
      }),
    ])
  })

  it('says nothing for a provisional Recurring mistake', async () => {
    const provisional = [
      mistakeRow('p1', { source: 'run' }),
      mistakeRow('p2', { source: 'run', recordedAt: '2026-04-02T00:00:00.000Z' }),
    ]
    const { turn, checkIns } = world(offer, { analysisRuns: mistakeStore(provisional) })
    await turn({ event: 'idle' })

    expect(await checkIns()).toEqual([])
  })

  it('says nothing for a resolved Recurring mistake', async () => {
    const { turn, submit, checkIns } = world(offer, { analysisRuns: mistakeStore(verifiedLogic) })
    await submit(1, 'pass')
    await turn({ event: 'idle' })

    expect(await checkIns()).toEqual([])
  })

  it('puts a failure run before the Recurring mistake', async () => {
    const { turn, submit, idleProposals } = world(offer, { analysisRuns: mistakeStore(verifiedLogic) })
    await submit(3)
    await turn({ event: 'idle' })

    expect((idleProposals()[0]!.context as TeacherContext).supportSign).toMatchObject({
      kind: 'failure_run', exerciseId: 'say_hello', failures: 3,
    })
  })

  it('uses a Recurring-mistake sign once', async () => {
    const { turn, stir, checkIns } = world(offer, { analysisRuns: mistakeStore(verifiedLogic) })
    await turn({ event: 'idle' })
    await stir()
    await turn({ event: 'idle' })

    expect(await checkIns()).toHaveLength(1)
  })

  it('drops the check-in and records stale when the State version moves before release', async () => {
    let version = 1
    const stateVersions = { async read() { return { version } } }
    const script: FakeAgentScript<TeacherContext> = {
      proposal: () => { version = 2; return { type: 'continue_plan' } },
      text: 'Want to look at it together?',
    }
    const { turn, checkIns } = world(script, { analysisRuns: mistakeStore(verifiedLogic), stateVersions })
    const state = await turn({ event: 'idle' })

    expect(state.conversation.some(message => message.author === 'teacher')).toBe(false)
    expect((await checkIns()).map(event => event.payload)).toEqual([
      expect.objectContaining({
        sign: { kind: 'recurring_mistake', moduleId: recurringModule, errorKind: 'logic' },
        outcome: 'stale',
      }),
    ])
  })

  it('drops the check-in and records stale when the student acts before release', async () => {
    let onPropose = () => {}
    const script: FakeAgentScript<TeacherContext> = {
      proposal: () => { onPropose(); return { type: 'continue_plan' } },
      text: 'Want to look at it together?',
    }
    const worldUnderTest = world(script, { analysisRuns: mistakeStore(verifiedLogic) })
    onPropose = () => {
      void worldUnderTest.activity.record({
        studentId: student, courseId: 'intro_python', type: 'submitted',
        payload: { moduleId: recurringModule, exerciseId: 'say_hello' },
      })
    }
    const state = await worldUnderTest.turn({ event: 'idle' })

    expect(state.conversation.some(message => message.author === 'teacher')).toBe(false)
    expect((await worldUnderTest.checkIns()).map(event => event.payload)).toEqual([
      expect.objectContaining({ sign: expect.objectContaining({ kind: 'recurring_mistake' }), outcome: 'stale' }),
    ])
  })
})

describe('checking in after a quiet period', () => {
  const idle = (turn: ReturnType<typeof world>['turn']) => turn({ event: 'idle' })
  const profile = (teacherCheckIns: boolean) => createMemoryProfileStore({
    [student]: { displayName: 'An', studentNumber: 'SWB0002', campus: 'Hanoi', picturePath: null, teacherCheckIns },
  })

  it('does not end the quiet period by going quiet again', async () => {
    const { turn, submit, activity, idleProposals } = world(offer, { analysisRuns: mistakeStore(verifiedLogic) })
    await submit(3)
    await idle(turn)
    await activity.record({ studentId: student, courseId: 'intro_python', type: 'went_idle', payload: { moduleId: recurringModule, exerciseId: 'say_hello' } })
    await idle(turn)

    expect(idleProposals()).toHaveLength(1)
  })

  it.each([
    ['the student switched Teacher check-ins off', { profile: profile(false) }],
    ['the server flag turns them off, whatever the switch', { profile: profile(true), teacherCheckInsOn: false }],
  ])('stays quiet when %s', async (_name, setting) => {
    const { turn, submit, checkIns, idleProposals } = world(offer, setting)
    await submit(3)
    await idle(turn)

    expect(idleProposals()).toEqual([])
    expect(await checkIns()).toEqual([])
  })

  it('never checks in because of a Daily plan', async () => {
    const { turn, checkIns, idleProposals } = world(offer, { dailyPlans: createMemoryDailyPlanStore() })
    const planned = await turn({ event: 'daily_plan' })
    await idle(turn)

    expect(planned.dailyPlan.status).toBe('ready')
    expect(idleProposals()).toEqual([])
    expect(await checkIns()).toEqual([])
  })
})

describe('the check-in report', () => {
  const minute = (value: number) => new Date(Date.UTC(2026, 3, 1, 0, value)).toISOString()

  it('counts delivered, silent and stale check-ins and how many were acted on', () => {
    const events = [
      { type: 'idle_check_in', time: minute(0), payload: { outcome: 'delivered' } },
      { type: 'run_finished', time: minute(5), payload: {} },
      { type: 'idle_check_in', time: minute(20), payload: { outcome: 'delivered' } },
      { type: 'submitted', time: minute(35), payload: {} },
      { type: 'idle_check_in', time: minute(40), payload: { outcome: 'silent' } },
      { type: 'idle_check_in', time: minute(50), payload: { outcome: 'stale' } },
    ]

    expect(checkInReport(events)).toEqual({ delivered: 2, silent: 1, stale: 1, useful: 1, usefulnessRate: 0.5 })
  })

  it('reports a zero rate when nothing was delivered', () => {
    expect(checkInReport([
      { type: 'idle_check_in', time: minute(0), payload: { outcome: 'silent' } },
    ])).toMatchObject({ delivered: 0, usefulnessRate: 0 })
  })
})

// How often one step reads the whole activity log. Each read pages the student's full history,
// so a step reads it once and works every figure out from that.
describe('activity log reads', () => {
  async function counted() {
    const log = createMemoryActivityLog()
    let reads = 0
    const activity = { ...log, forStudent: (id: string) => { reads++; return log.forStudent(id) } }
    const under = world({
      proposal: { type: 'continue_plan' },
      text: 'Want to look at it together?',
    }, { activity, analysisRuns: mistakeStore(verifiedLogic), dailyPlans: createMemoryDailyPlanStore() })
    await under.submit(1)
    await under.turn({ event: 'daily_plan' })
    const during = async (act: () => Promise<unknown>) => {
      reads = 0
      await act()
      return reads
    }
    return { ...under, during }
  }

  it('reads it once to redraw the workspace with a plan for today', async () => {
    const { turn, during } = await counted()

    expect(await during(() => turn({ event: 'open' }))).toBe(1)
    expect(await during(() => turn({ event: 'select_module', moduleId: recurringModule }))).toBe(1)
  })

  it('reads it once per step of a message', async () => {
    const { turn, during } = await counted()

    // The Teacher's context and the final redraw.
    expect(await during(() => turn({ event: 'message', text: 'What does print do?' }))).toBe(2)
  })

  it('reads it a bounded number of times for a delivered check-in', async () => {
    const { turn, stir, during, checkIns } = await counted()
    await stir()

    // Quiet period, sign, context, the stale check's two reads and the final redraw.
    expect(await during(() => turn({ event: 'idle' }))).toBe(6)
    expect((await checkIns()).map(event => event.payload.outcome)).toEqual(['delivered'])
  })
})

// The records are read once per step, so what arrives while the Teacher is proposing must still
// be seen by the fresh read before release.
describe('the stale check reads again', () => {
  it.each([
    ['a message', { type: 'message_sent' as const, payload: { moduleId: recurringModule } }],
    ['a move to another exercise', { type: 'module_opened' as const, payload: { moduleId: recurringModule, exerciseId: 'another_exercise' } }],
  ])('drops the check-in when %s arrives during the proposal', async (_name, event) => {
    let act = () => {}
    const under = world({ proposal: () => { act(); return { type: 'continue_plan' } }, text: 'Want to look at it together?' },
      { analysisRuns: mistakeStore(verifiedLogic) })
    act = () => { void under.activity.record({ studentId: student, courseId: 'intro_python', ...event }) }
    await under.turn({ event: 'idle' })

    expect((await under.checkIns()).map(row => row.payload.outcome)).toEqual(['stale'])
  })

  it('returns the records of the attempt its State version describes', async () => {
    const log = createMemoryActivityLog()
    const run = () => log.record({ studentId: student, courseId: 'intro_python', type: 'code_run', payload: {} })
    let reads = 0
    // A run arrives during the first attempt, so that bracket fails and the second one counts.
    const stateVersions = {
      async read() {
        if (++reads === 2) await run()
        return { rows: (await log.forStudent(student)).length }
      },
    }
    const course = courseFromSpec(pythonCourseSpec)
    const module = course.studyModules[0]!
    const { records, context } = await learningContextWithRecords(
      { studentId: student, courseId: course.id, moduleId: module.id, exercise: module.exercises[0] },
      { course, sources: { activity: log, stateVersions } },
    )

    expect(reads).toBe(4)
    expect(records.allActivity).toHaveLength(1)
    expect(context.stateVersion).toBeDefined()
  })
})
