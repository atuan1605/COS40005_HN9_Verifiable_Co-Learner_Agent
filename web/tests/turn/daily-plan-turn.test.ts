import { describe, expect, it } from 'vitest'
import { createMemoryActivityLog } from '../../server/activity-recorder'
import type { TeacherContext } from '../../server/agents'
import { courseFromSpec, pythonCourseSpec } from '../../server/course'
import { createFakeSandbox } from '../../server/sandbox'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryCourseStore } from '../../server/storage/course-store'
import { createMemoryDailyPlanStore } from '../../server/storage/daily-plan-store'
import { createMemoryDecisionLogStore } from '../../server/storage/decision-log'
import { createMemoryQuizAnswerStore } from '../../server/storage/quiz-answer-store'
import { createMemorySubmissionStore } from '../../server/storage/submission-store'
import { createMemoryTeacherRunLog } from '../../server/storage/teacher-run-log'
import { createMemoryEvidenceStore, createMemoryMasteryStore, createMemoryUnlockStore } from '../../server/student-model'
import { createMemoryTurnEnvironment } from '../../server/turn/memory-turn-environment'
import { startTurn } from '../../server/turn/start-turn'
import type { DailyPlanView, RedrawState } from '../../shared/turn'
import { createFakeAgents, type FakeAgentScript } from '../support/fake-agents'
import { handleTurn, type TurnOptions } from '../support/memory-turn'

const student = '6f1b0c1e-5555-4555-8555-555555555555'
const course = courseFromSpec(pythonCourseSpec)
const moduleOf = (id: string) => course.studyModules.find(module => module.id === id)!
const quiet: FakeAgentScript<TeacherContext> = { proposal: null }

// The first three items of a new student, in course order.
const firstThree = ['materials:', 'quiz:print-text', 'quiz:comment-line']

function world(script: FakeAgentScript<TeacherContext> = quiet, extra: TurnOptions = {}) {
  let clock = new Date('2027-03-01T03:00:00.000Z')
  const now = () => clock
  let takes = 0
  let interviewSince: string | null = null
  const stores = {
    now,
    dailyPlans: createMemoryDailyPlanStore(now),
    activity: createMemoryActivityLog(now),
    decisions: createMemoryDecisionLogStore(),
    quizAnswers: createMemoryQuizAnswerStore(),
    submissions: createMemorySubmissionStore(),
    evidence: createMemoryEvidenceStore(),
    unlocks: createMemoryUnlockStore(),
    mastery: createMemoryMasteryStore(),
    teacherRuns: createMemoryTeacherRunLog(),
    interviews: { openSince: async () => interviewSince },
    dailyTurns: { take: async () => (takes++, true) },
    sandbox: createFakeSandbox(({ tests }) => ({
      outcome: 'checked' as const,
      results: tests.map(test => ({ name: test.name, passed: true, expected: test.expected, actual: test.expected })),
    })),
    ...extra,
  }
  const agents = createFakeAgents(script)
  const conversation = createMemoryConversationStore({ [student]: 'An' })
  const turn = (body: object) => handleTurn({ sessionStudentId: student, body }, conversation, agents, stores)
  const ask = () => turn({ event: 'daily_plan' })
  const open = () => turn({ event: 'open' })
  const answer = (moduleId: string, questionId: string, right = true) => {
    const { correctIndex } = moduleOf(moduleId).quiz.find(question => question.id === questionId)!
    return turn({ event: 'quiz_answer', moduleId, questionId, choice: right ? correctIndex : (correctIndex + 1) % 4 })
  }
  const pass = async (moduleId: string, exerciseId: string) => {
    await turn({ event: 'select_module', moduleId })
    await turn({ event: 'select_exercise', exerciseId })
    return turn({ event: 'submission', code: 'print(1)', results: [{ name: 'a', passed: true, expected: '', actual: '' }] })
  }
  // A minute on a module's materials, as the activity log records it.
  const read = async (moduleId: string) => {
    await stores.activity.record({ studentId: student, courseId: course.id, type: 'module_opened', payload: { moduleId } })
    clock = new Date(clock.getTime() + 60_000)
    await stores.activity.record({ studentId: student, courseId: course.id, type: 'mode_switched', payload: { mode: 'practice' } })
  }
  // Every item of a module, done.
  const finish = async (moduleId: string) => {
    await read(moduleId)
    for (const question of moduleOf(moduleId).quiz) await answer(moduleId, question.id)
    for (const exercise of moduleOf(moduleId).exercises) await pass(moduleId, exercise.id)
  }
  const planCalls = () => agents.exchanges.filter(exchange => exchange.phase === 'plan')
  return {
    ...stores, agents, conversation, turn, ask, open, answer, pass, read, finish, planCalls,
    takes: () => takes,
    interview: () => { interviewSince = clock.toISOString() },
    setClock: (iso: string) => { clock = new Date(iso) },
  }
}

function steps(view: DailyPlanView) {
  if (view.status !== 'ready') throw new Error(`The plan is ${view.status}.`)
  return view.steps
}

const picked = (state: RedrawState) => steps(state.dailyPlan).map(step => `${step.kind}:${step.ref}`)
const done = (state: RedrawState) => steps(state.dailyPlan).map(step => step.done)

describe('making the daily plan', () => {
  it('is missing on the first open, made once and then reused', async () => {
    const under = world()
    expect((await under.open()).dailyPlan).toEqual({ status: 'missing' })

    const before = under.takes()
    const made = await under.ask()
    expect(made.dailyPlan).toMatchObject({ status: 'ready', day: '2027-03-01' })
    expect(steps(made.dailyPlan)[0]).toEqual({
      id: expect.any(String), kind: 'materials', ref: '', moduleId: 'getting_started',
      moduleName: 'Getting Started with Programming and Python', title: 'Read the module materials', done: false, reason: null,
    })
    expect(picked(made)).toEqual(firstThree)

    await under.ask()
    expect(under.takes() - before).toBe(1)
    expect((await under.open()).dailyPlan).toEqual(made.dailyPlan)
    expect(under.planCalls()).toHaveLength(1)
  })

  it('keeps course order and only grounded reasons, whatever the Teacher sends', async () => {
    const under = world({
      proposal: null,
      plan: (context) => {
        const [materials, question] = context.planCandidates!
        return {
          type: 'propose_plan',
          steps: [
            { moduleId: 'getting_started', kind: 'exercise', ref: 'say_hello', reason: { findingId: 'invented', text: 'Trust me.' } },
            { moduleId: 'variables', kind: 'materials', ref: '' },
            { moduleId: question!.moduleId, kind: question!.kind, ref: question!.ref },
            { moduleId: materials!.moduleId, kind: materials!.kind, ref: materials!.ref, reason: { findingId: materials!.fact.id, text: 'It comes next.' } },
          ].slice(0, 3) as never,
        }
      },
    })
    const made = await under.ask()

    expect(picked(made)).toEqual(['quiz:print-text', 'exercise:say_hello'])
  })

  it('records the ruling and what the run cost', async () => {
    const under = world({
      proposal: null,
      plan: context => ({
        type: 'propose_plan',
        steps: context.planCandidates!.slice(0, 2).reverse().map(({ moduleId, kind, ref, fact }) =>
          ({ moduleId, kind, ref, reason: { findingId: fact.id, text: `Do ${kind}.` } })),
      }),
    })
    const made = await under.ask()

    expect(steps(made.dailyPlan).map(step => step.reason)).toEqual(['Do materials.', 'Do quiz.'])
    expect(await under.decisions.list({ studentId: student })).toContainEqual(expect.objectContaining({
      proposedMove: 'propose_plan', verdict: 'allow', reasonCode: 'ROLE_PERMITTED',
    }))
    expect(under.teacherRuns.runs).toEqual([expect.objectContaining({ phase: 'plan', outcome: 'ok' })])
    expect(await under.dailyPlans.forDay(student, '2027-03-01')).toMatchObject({ source: 'teacher', decisionTurnId: expect.any(String) })
  })

  it('starts a new day at midnight in Vietnam, not UTC', async () => {
    const under = world()
    under.setClock('2027-03-01T16:59:00.000Z')
    expect((await under.ask()).dailyPlan).toMatchObject({ day: '2027-03-01' })

    under.setClock('2027-03-01T17:00:00.000Z')
    expect((await under.open()).dailyPlan).toEqual({ status: 'missing' })
    expect((await under.ask()).dailyPlan).toMatchObject({ day: '2027-03-02' })
  })

  it('runs on into an open module and never a closed one', async () => {
    const closed = world()
    await closed.read('getting_started')
    for (const question of ['print-text', 'comment-line', 'program-steps']) await closed.answer('getting_started', question)
    await closed.pass('getting_started', 'say_hello')
    await closed.pass('getting_started', 'join_words')

    const short = await closed.ask()
    expect(steps(short.dailyPlan).every(step => step.moduleId === 'getting_started')).toBe(true)

    const open = world()
    await open.read('getting_started')
    for (const question of ['print-text', 'comment-line', 'program-steps']) await open.answer('getting_started', question)
    await open.pass('getting_started', 'say_hello')
    await open.pass('getting_started', 'join_words')
    await open.unlocks.record(student, ['variables'])

    expect(picked(await open.ask())).toEqual(['exercise:sign_the_program', 'materials:', 'quiz:input-arithmetic'])
  })

  it('is the same plan whichever module is open', async () => {
    const under = world()
    await under.unlocks.record(student, ['variables'])
    const made = await under.ask()

    expect((await under.turn({ event: 'preview_module', moduleId: 'variables' })).dailyPlan).toEqual(made.dailyPlan)
    expect((await under.turn({ event: 'select_module', moduleId: 'variables' })).dailyPlan).toEqual(made.dailyPlan)
  })

  it('offers a review of a weak spot first in its module', async () => {
    const under = world()
    await under.answer('getting_started', 'print-text', false)
    await under.answer('getting_started', 'comment-line', false)

    const made = await under.ask()
    expect(picked(made)).toEqual(['review_mistakes:', 'materials:', 'quiz:print-text'])
    expect(steps(made.dailyPlan)[0]!.title).toBe('Review the mistakes still open in this module')
  })

  it.each([
    ['the model fails', { proposal: null, plan: () => { throw new Error('The language model failed.') } }, {}],
    ['the Teacher proposes nothing', quiet, {}],
    ['the plan is blocked', { proposal: null, plan: { type: 'propose_plan', steps: [{ moduleId: 'loops', kind: 'materials', ref: '' }] } }, {}],
    ['the daily turns are used up', quiet, { dailyTurns: { take: async () => false } }],
  ] as const)('takes the next three items without reasons when %s', async (_cause, script, extra) => {
    const under = world(script as FakeAgentScript<TeacherContext>, extra)
    const made = await under.ask()

    expect(picked(made)).toEqual(firstThree)
    expect(steps(made.dailyPlan).map(step => step.reason)).toEqual([null, null, null])
    expect(made.notice).toBeUndefined()
    expect(await under.dailyPlans.forDay(student, '2027-03-01')).toMatchObject({ source: 'fallback' })
  })

  it('takes the next three items when the model does not answer in time', async () => {
    const under = world(quiet, { dailyPlanWaitMs: 5 })
    under.agents.teacher.plan = () => new Promise(() => {})

    expect(picked(await under.ask())).toEqual(firstThree)
  })

  it('takes the next three items without a model, spending no turn', async () => {
    let takes = 0
    const now = () => new Date('2027-03-01T03:00:00.000Z')
    const environment = createMemoryTurnEnvironment({
      now, dailyPlans: createMemoryDailyPlanStore(now),
      conversations: createMemoryConversationStore({ [student]: 'An' }),
      dailyTurns: { take: async () => (takes++, true) },
    })
    const started = await startTurn(
      { sessionStudentId: student, body: { event: 'daily_plan' }, acceptsStream: false },
      { environment, modelFor: async () => { throw new Error('The API key is blank, and a real model needs it.') } },
    )

    expect(picked(started.state!)).toEqual(firstThree)
    expect(takes).toBe(0)
  })

  it('keeps one plan when two pages ask at once', async () => {
    const under = world()
    const [first, second] = await Promise.all([under.ask(), under.ask()])

    expect(first.dailyPlan).toEqual(second.dailyPlan)
  })

  it('answers with the stored plan when another request stored one first', async () => {
    const under = world()
    const winner = { day: '2027-03-01', steps: [{ moduleId: 'getting_started', kind: 'quiz' as const, ref: 'program-steps' }], source: 'fallback' as const, decisionTurnId: null }
    under.agents.teacher.plan = async () => {
      await under.dailyPlans.add(student, winner)
      return null
    }

    expect(picked(await under.ask())).toEqual(['quiz:program-steps'])
  })
})

describe('the Planning brief behind a plan', () => {
  it('carries a finding from an earlier module, and an ordinary chat turn writes none', async () => {
    const under = world({
      proposal: { type: 'answer_question', scope: 'variables' },
      text: 'It holds a value.',
      plan: context => ({
        type: 'propose_plan',
        steps: context.planCandidates.slice(0, 1).map(({ moduleId, kind, ref }) => ({
          moduleId, kind, ref, reason: { findingId: 'quiz:getting_started:question:print-text', text: 'You missed this one.' },
        })),
      }),
    })
    await under.unlocks.record(student, ['variables'])
    await under.turn({ event: 'select_module', moduleId: 'getting_started' })
    await under.answer('getting_started', 'print-text', false)
    await under.turn({ event: 'message', text: 'What is a variable?' })
    const briefs = async () => (await under.decisions.list({ studentId: student })).filter(row => row.proposedMove === 'planning_brief')
    expect(await briefs()).toEqual([])

    const made = await under.ask()

    expect(steps(made.dailyPlan)[0]!.reason).toBe('You missed this one.')
    expect((await briefs())[0]!.brief!.findings).toContainEqual(expect.objectContaining({ moduleId: 'getting_started' }))
  })

  it('stores only candidates, each once, with the VerifyShield off', async () => {
    const step = { moduleId: 'getting_started', kind: 'quiz' as const, ref: 'print-text' }
    const under = world({ proposal: null, plan: { type: 'propose_plan', steps: [step, step, { ...step, moduleId: 'loops' }] } }, { verifyShieldOn: false })

    expect(picked(await under.ask())).toEqual(['quiz:print-text'])
  })
})

describe('what counts as done', () => {
  it('ticks each kind of item from its record, and nothing outside the plan', async () => {
    const under = world({
      proposal: null,
      plan: { type: 'propose_plan', steps: [
        { moduleId: 'getting_started', kind: 'materials', ref: '' },
        { moduleId: 'getting_started', kind: 'quiz', ref: 'print-text' },
        { moduleId: 'getting_started', kind: 'exercise', ref: 'say_hello' },
      ] },
    })
    await under.ask()
    expect(done(await under.answer('getting_started', 'comment-line'))).toEqual([false, false, false])
    expect(done(await under.pass('getting_started', 'join_words'))).toEqual([false, false, false])

    expect(done(await under.answer('getting_started', 'print-text'))).toEqual([false, true, false])
    expect(done(await under.pass('getting_started', 'say_hello'))).toEqual([false, true, true])
    await under.read('getting_started')
    expect(done(await under.open())).toEqual([true, true, true])
  })

  it('ticks a review once the module is no longer a weak spot', async () => {
    const under = world()
    await under.answer('getting_started', 'print-text', false)
    await under.answer('getting_started', 'comment-line', false)
    await under.ask()

    await under.turn({ event: 'quiz_answer', moduleId: 'getting_started', questionId: 'print-text', choice: 1, practiceEventId: crypto.randomUUID() })
    const state = await under.turn({ event: 'quiz_answer', moduleId: 'getting_started', questionId: 'comment-line', choice: 3, practiceEventId: crypto.randomUUID() })

    expect(done(state)[0]).toBe(true)
  })

  it('changes no mastery or unlock', async () => {
    const under = world()
    const before = await under.open()
    const after = await under.ask()

    expect(after.courseRoadmap).toEqual(before.courseRoadmap)
    expect(await under.evidence.forStudent(student)).toEqual([])
  })

  it('leaves out a step the course no longer has, and asks for nothing when none is left', async () => {
    const under = world()
    await under.dailyPlans.add(student, {
      day: '2027-03-01', source: 'fallback', decisionTurnId: null,
      steps: [{ moduleId: 'getting_started', kind: 'quiz', ref: 'gone' }, { moduleId: 'getting_started', kind: 'quiz', ref: 'print-text' }],
    })
    expect(picked(await under.open())).toEqual(['quiz:print-text'])

    const gone = world()
    await gone.dailyPlans.add(student, {
      day: '2027-03-01', source: 'fallback', decisionTurnId: null, steps: [{ moduleId: 'gone', kind: 'materials', ref: '' }],
    })
    expect((await gone.ask()).dailyPlan).toEqual({ status: 'unavailable' })
  })
})

describe('a short day', () => {
  // A course whose only open module is all there is to study.
  const alone = () => createMemoryCourseStore([courseFromSpec({ ...pythonCourseSpec, modules: pythonCourseSpec.modules.slice(0, 1) })])

  it('has fewer than three items rather than filler', async () => {
    const under = world(quiet, { courses: alone() })
    await under.read('getting_started')
    for (const question of ['print-text', 'comment-line', 'program-steps']) await under.answer('getting_started', question)
    await under.pass('getting_started', 'say_hello')
    await under.pass('getting_started', 'join_words')

    expect(picked(await under.ask())).toEqual(['exercise:sign_the_program'])
  })

  it('says the course is complete, storing nothing and asking no model', async () => {
    const under = world(quiet, { courses: alone() })
    await under.finish('getting_started')
    const state = await under.ask()

    expect(state.dailyPlan).toEqual({ status: 'complete' })
    expect(under.planCalls()).toEqual([])
    expect(await under.dailyPlans.forDay(student, '2027-03-01')).toBeNull()
  })

  const halfMastered = [{ moduleId: 'getting_started', mastery: 0.5, passedExercise: true, everMastered: false }]

  it('says to practise the module more when its items are done but it is not mastered', async () => {
    const under = world(quiet, { courses: alone(), mastery: { forStudent: async () => halfMastered, save: async () => halfMastered } })
    await under.finish('getting_started')

    expect((await under.ask()).dailyPlan).toEqual({
      status: 'practise', moduleId: 'getting_started', moduleName: 'Getting Started with Programming and Python',
    })
    expect(under.planCalls()).toEqual([])
  })
})

describe('when no plan can be made', () => {
  it('makes nothing and spends nothing during an Interview', async () => {
    const under = world()
    under.interview()

    expect((await under.open()).dailyPlan).toEqual({ status: 'unavailable' })
    expect((await under.ask()).dailyPlan).toEqual({ status: 'unavailable' })
    expect(under.planCalls()).toEqual([])
    expect(under.takes()).toBe(0)
    expect(await under.dailyPlans.forDay(student, '2027-03-01')).toBeNull()
  })

  it('is unavailable where no plan is kept', async () => {
    const under = world(quiet, { dailyPlans: null })

    expect((await under.ask()).dailyPlan).toEqual({ status: 'unavailable' })
    expect(under.planCalls()).toEqual([])
  })
})

describe('the Teacher and today\'s plan', () => {
  it('reads the plan with what is done', async () => {
    const under = world({ proposal: { type: 'answer_question', scope: 'getting_started' }, text: 'Your plan is above.' })
    await under.ask()
    await under.answer('getting_started', 'print-text')
    await under.turn({ event: 'message', text: 'What is my plan today?' })

    const proposed = under.agents.exchanges.findLast(exchange => exchange.phase === 'propose')!
    expect(proposed.context.dailyPlan).toEqual({
      day: '2027-03-01',
      steps: [
        { title: 'Read the module materials', moduleName: 'Getting Started with Programming and Python', done: false, reason: null },
        expect.objectContaining({ done: true }),
        expect.objectContaining({ done: false }),
      ],
    })
  })
})

describe('when the plans cannot be read', () => {
  it('still opens the workspace and marks an answer, without a plan', async () => {
    const down = async () => { throw new Error('daily_plans is unreachable') }
    const { open, answer } = world(quiet, { dailyPlans: { forDay: down, add: down } })
    expect((await open()).dailyPlan).toEqual({ status: 'unavailable' })
    expect((await answer('getting_started', 'print-text')).dailyPlan).toEqual({ status: 'unavailable' })
  })
})
