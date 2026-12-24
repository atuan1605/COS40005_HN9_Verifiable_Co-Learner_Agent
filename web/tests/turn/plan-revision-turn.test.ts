import { describe, expect, it } from 'vitest'
import { createFakeAgents, type FakeAgentScript } from '../support/fake-agents'

import { createMemoryActivityLog } from '../../server/activity-recorder'
import type { PlanStep } from '../../server/learning-plan'
import { planStepTitle } from '../../server/learning-plan'
import { createFakeSandbox } from '../../server/sandbox'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryProfileStore } from '../../server/storage/profile-store'
import { createMemoryDecisionLogStore } from '../../server/storage/decision-log'
import { createMemoryLearningPlanStore } from '../../server/storage/learning-plan-store'
import { createMemoryQuizAnswerStore } from '../../server/storage/quiz-answer-store'
import { createMemorySubmissionStore } from '../../server/storage/submission-store'
import { createMemoryEvidenceStore } from '../../server/student-model'
import type { TeacherContext } from '../../server/agents'
import { handleTurn } from '../support/memory-turn'

const student = '6f1b0c1e-3333-4333-8333-333333333333'
const reviewTitle = planStepTitle({ kind: 'review_mistakes', ref: '' }, { materials: [], quiz: [], exercises: [] })
const failing = [
  { name: 'greeting for An', passed: false, expected: 'Hello, An', actual: '' },
  { name: 'greeting for Mai', passed: false, expected: 'Hello, Mai', actual: '' },
  { name: 'greeting for world', passed: false, expected: 'Hello, world', actual: '' },
]
const longAgo = new Date(Date.now() - 3_600_000)

// One student's world: every store a turn reads, and a plan agreed an hour ago.
function world(
  steps: PlanStep[],
  teacherScript: FakeAgentScript<TeacherContext>,
  agreed = true,
  setting: { teacherCheckIns?: boolean } = {},
  teacherCheckInsOn?: boolean,
) {
  // The seeded plan is an hour old; every revision after it is stamped by the real clock.
  let seeded = false
  const plans = createMemoryLearningPlanStore(() => {
    if (seeded) return new Date()
    seeded = true
    return longAgo
  })
  const stores = {
    plans,
    activity: createMemoryActivityLog(),
    decisions: createMemoryDecisionLogStore(),
    quizAnswers: createMemoryQuizAnswerStore(),
    submissions: createMemorySubmissionStore(),
    evidence: createMemoryEvidenceStore(),
    sandbox: createFakeSandbox({ outcome: 'checked', results: failing }),
    profile: createMemoryProfileStore({
      [student]: { displayName: 'An', studentNumber: 'SWB0002', campus: 'Hanoi', picturePath: null, ...setting },
    }),
    teacherCheckInsOn,
  }
  const agents = createFakeAgents(teacherScript)
  const conversation = createMemoryConversationStore({ [student]: 'An' })
  const ready = plans.append(student, {
    moduleId: 'getting_started',
    revision: 1,
    steps,
    currentStep: 0,
    agreedAt: agreed ? longAgo.toISOString() : null,
    trigger: null,
    decisionTurnId: null,
  })
  const turn = async (body: object) => {
    await ready
    return handleTurn({ sessionStudentId: student, body }, conversation, agents, stores)
  }
  const submit = (code = 'def hello(name):\n    return name\n') =>
    turn({ event: 'submission', code, results: failing })
  return { ...stores, agents, turn, submit }
}

const revisedSteps = [{ kind: 'exercise' as const, ref: 'join_words' }]
const revise: FakeAgentScript<TeacherContext> = {
  proposal: { type: 'revise_plan', steps: revisedSteps },
  text: 'Let us try another route.',
}
const practise: PlanStep[] = [{ kind: 'exercise', ref: 'say_hello' }]

describe('revising the plan as failures pile up', () => {
  it('turns a revision into a check-in while one failure is not yet a weak spot', async () => {
    const { turn, submit, plans, decisions } = world(practise, revise)
    await submit()

    expect(await plans.latest(student, 'getting_started')).toMatchObject({ revision: 1 })
    expect(await decisions.list({ studentId: student })).toContainEqual(expect.objectContaining({
      proposedMove: 'revise_plan',
      verdict: 'downgrade',
      ruledMove: 'continue_plan',
      reasonCode: 'PLAN_NO_TRIGGER',
    }))
    await turn({ event: 'open' })
  })

  it('revises once a second failure makes the module a weak spot, recording the trigger and the decision', async () => {
    const { submit, plans, decisions } = world(practise, revise)
    await submit()
    const state = await submit()

    const latest = await plans.latest(student, 'getting_started')
    expect(latest).toMatchObject({ revision: 2, trigger: 'repeated_mistakes', steps: [{ kind: 'exercise', ref: 'join_words' }] })
    expect(state.learningPlan).toMatchObject({ revision: 2, steps: [{ id: 'exercise:join_words' }] })
    const ruled = (await decisions.list({ studentId: student })).filter(decision => decision.turnId === latest!.decisionTurnId)
    expect(ruled).toContainEqual(expect.objectContaining({ proposedMove: 'revise_plan', verdict: 'allow' }))
    expect(ruled.find(decision => decision.proposedMove === 'revise_plan')).not.toHaveProperty('research')
  })

  it('keeps nudging a revision that still does not review the mistakes', async () => {
    const { submit, plans } = world(practise, revise)
    await submit()
    await submit()
    await new Promise(resolve => setTimeout(resolve, 5))
    await submit()

    expect(await plans.latest(student, 'getting_started')).toMatchObject({ revision: 3, trigger: 'repeated_mistakes' })
  })

  it('counts failures of different exercises towards the same module weak spot', async () => {
    const { turn, plans } = world(practise, revise)
    for (const exerciseId of ['say_hello', 'join_words']) {
      await turn({ event: 'select_exercise', exerciseId })
      await turn({ event: 'submission', code: 'x', results: failing })
    }

    expect(await plans.latest(student, 'getting_started')).toMatchObject({ revision: 2, trigger: 'repeated_mistakes' })
  })
})

describe('revising the plan when the module becomes a weak spot', () => {
  const review: FakeAgentScript<TeacherContext> = {
    proposal: { type: 'revise_plan', steps: [{ kind: 'review_mistakes', ref: '' }] },
    text: 'Let us review the mistakes still open here.',
  }

  it('writes no brief when a trigger-bearing turn only answers a question', async () => {
    const answer: FakeAgentScript<TeacherContext> = {
      proposal: { type: 'answer_question', scope: 'getting_started' },
      text: 'A function takes its arguments in brackets.',
    }
    const { submit, decisions } = world(practise, answer)
    await submit()
    await submit()

    expect((await decisions.list({ studentId: student }))
      .filter(decision => decision.proposedMove === 'planning_brief')).toEqual([])
  })

  it('writes a fresh brief before the revision and keeps the reason on the revised step', async () => {
    const reason = { findingId: 'mistake:getting_started:exercise:say_hello', text: 'Say hello was missed twice.' }
    const reasoned: FakeAgentScript<TeacherContext> = {
      proposal: { type: 'revise_plan', steps: [{ kind: 'exercise', ref: 'join_words', reason }] },
      text: 'Let us try another route.',
    }
    const { submit, plans, decisions } = world(practise, reasoned)
    await submit()
    const state = await submit()

    const latest = await plans.latest(student, 'getting_started')
    expect(latest).toMatchObject({ revision: 2, steps: [{ kind: 'exercise', ref: 'join_words', reason }] })
    expect(state.learningPlan).toMatchObject({ revision: 2, steps: [{ id: 'exercise:join_words', reason: 'Say hello was missed twice.' }] })

    const turn = (await decisions.list({ studentId: student })).filter(decision => decision.turnId === latest!.decisionTurnId)
    expect(turn).toContainEqual(expect.objectContaining({ proposedMove: 'planning_brief', verdict: 'allow' }))
    expect(turn).toContainEqual(expect.objectContaining({ proposedMove: 'revise_plan', verdict: 'allow' }))
    const brief = turn.find(decision => decision.proposedMove === 'planning_brief')
    expect(brief?.brief?.findings.map(finding => finding.id)).toContain(reason.findingId)
  })

  it('keeps the reading of an unchanged materials step through a revision', async () => {
    const reading = { passageId: 'think-python:0', documentTitle: 'Think Python', section: '1.3 The first program', page: 4 }
    const withReading: PlanStep[] = [{ kind: 'materials', ref: '', reading }, { kind: 'exercise', ref: 'say_hello' }]
    const keep: FakeAgentScript<TeacherContext> = {
      proposal: { type: 'revise_plan', steps: [{ kind: 'materials', ref: '', reading: { passageId: reading.passageId } }, { kind: 'exercise', ref: 'join_words' }] },
      text: 'Let us try another route.',
    }
    const { submit, plans, agents, decisions } = world(withReading, keep)
    await submit()
    await submit()

    expect(await plans.latest(student, 'getting_started')).toMatchObject({ revision: 2, steps: [{ kind: 'materials', reading }, { kind: 'exercise', ref: 'join_words' }] })
    const proposed = agents.exchanges.filter(exchange => exchange.phase === 'propose').at(-1)!
    expect(proposed.context.plan!.steps[0]).toMatchObject({ reading: { passageId: reading.passageId } })

    const revision = (await plans.latest(student, 'getting_started'))!.decisionTurnId
    const decided = (await decisions.list({ studentId: student })).find(decision =>
      decision.turnId === revision && decision.proposedMove === 'revise_plan')!
    expect(decided.research).toEqual({
      findings: [{
        id: 'passage:getting_started:passage:think-python:0',
        record: 'passage:think-python:0',
        moduleId: 'getting_started',
        text: 'A concept question in Getting Started with Programming and Python was answered from §1.3 The first program of Think Python, p. 4.',
        documentTitle: 'Think Python',
        section: '1.3 The first program',
        page: 4,
      }],
    })
  })

  it('turns a review revision into a check-in while the module is not yet a weak spot', async () => {
    const { submit, plans, decisions } = world(practise, review)
    await submit()

    expect(await plans.latest(student, 'getting_started')).toMatchObject({ revision: 1 })
    expect(await decisions.list({ studentId: student })).toContainEqual(expect.objectContaining({
      proposedMove: 'revise_plan',
      verdict: 'downgrade',
      reasonCode: 'PLAN_NO_TRIGGER',
    }))
  })

  it('revises onto the review step once two mistakes stay unresolved in the module', async () => {
    const { submit, plans, decisions } = world(practise, review)
    await submit()
    const state = await submit()

    const latest = await plans.latest(student, 'getting_started')
    expect(latest).toMatchObject({ revision: 2, trigger: 'repeated_mistakes', steps: [{ kind: 'review_mistakes', ref: '' }] })
    expect(state.learningPlan).toMatchObject({
      revision: 2,
      steps: [{ id: 'review_mistakes', title: reviewTitle, done: false }],
    })
    const ruled = (await decisions.list({ studentId: student })).filter(decision => decision.turnId === latest!.decisionTurnId)
    expect(ruled).toContainEqual(expect.objectContaining({ proposedMove: 'revise_plan', verdict: 'allow' }))
  })

  it('answers a later failure with a check-in, because the revision already reviews the mistakes', async () => {
    const { submit, plans } = world(practise, review)
    await submit()
    await submit()
    await new Promise(resolve => setTimeout(resolve, 5))
    await submit()

    expect(await plans.latest(student, 'getting_started')).toMatchObject({ revision: 2 })
  })
})

describe('revising the plan for a wrong answer', () => {
  it('revises after a wrong quiz answer', async () => {
    const { turn, plans } = world([{ kind: 'quiz', ref: 'print-text' }], revise)
    await turn({ event: 'quiz_answer', moduleId: 'getting_started', questionId: 'print-text', choice: 0 })

    expect(await plans.latest(student, 'getting_started')).toMatchObject({ revision: 2, trigger: 'wrong_quiz_answer' })
  })

  it('does not revise for how one submission is written: only its failed tests count, once', async () => {
    const { submit, plans } = world(practise, revise)
    await submit('print(Hello)\n')

    expect(await plans.latest(student, 'getting_started')).toMatchObject({ revision: 1 })
  })

  it('brings the teacher in when a right answer finishes a step, and revises on it', async () => {
    const { turn, plans, agents } = world([{ kind: 'quiz', ref: 'print-text' }, { kind: 'exercise', ref: 'say_hello' }], revise)
    await turn({ event: 'quiz_answer', moduleId: 'getting_started', questionId: 'print-text', choice: 1 })

    expect(agents.exchanges.some(exchange => exchange.agent === 'teacher' && exchange.phase === 'propose')).toBe(true)
    expect(await plans.latest(student, 'getting_started')).toMatchObject({ revision: 2, trigger: 'step_done' })
  })

  it('stays quiet on a right answer that finishes nothing', async () => {
    const { turn, agents } = world(practise, revise)
    await turn({ event: 'quiz_answer', moduleId: 'getting_started', questionId: 'print-text', choice: 1 })

    expect(agents.exchanges).toHaveLength(0)
  })
})

describe('the approach step', () => {
  const approach: PlanStep[] = [{ kind: 'approach', ref: 'say_hello' }, { kind: 'try', ref: 'say_hello' }, { kind: 'exercise', ref: 'say_hello' }]
  const hint: FakeAgentScript<TeacherContext> = {
    proposal: { type: 'hint_level_N', level: 1, scope: 'getting_started' },
    text: 'How is it going?',
  }

  it('keeps the student\'s next message as their approach and moves to trying it', async () => {
    const { turn, activity } = world(approach, hint)
    const before = await turn({ event: 'open' })
    expect(before.learningPlan).toMatchObject({ currentStep: 0, steps: [{ done: false }, { done: false }, { done: false }] })

    const state = await turn({ event: 'message', text: 'I will print the greeting with the name added.' })

    expect(activity.events).toContainEqual(expect.objectContaining({
      type: 'approach_written',
      payload: { moduleId: 'getting_started', exerciseId: 'say_hello' },
    }))
    expect(state.learningPlan).toMatchObject({ currentStep: 1, steps: [{ done: true }, { current: true }, { done: false }] })
  })

  it('does not keep a message as the approach before the student agreed to the plan', async () => {
    const { turn, activity } = world(approach, hint, false)
    await turn({ event: 'message', text: 'I will print it.' })

    expect(activity.events.filter(event => event.type === 'approach_written')).toHaveLength(0)
  })

  it('lets a wrong approach be tried: a hint becomes a check-in until the student runs or submits', async () => {
    const { turn, decisions, agents } = world(approach, hint)
    await turn({ event: 'message', text: 'I will print the greeting.' })

    expect(await decisions.list({ studentId: student })).toContainEqual(expect.objectContaining({
      proposedMove: 'hint_level_1',
      verdict: 'downgrade',
      ruleId: 'approach_before_correction',
      ruledMove: 'continue_plan',
    }))
    const rendered = agents.exchanges.filter(exchange => exchange.phase === 'render').at(-1)
    expect(rendered?.move).toEqual({ type: 'continue_plan' })
  })

  it('corrects once the student has submitted since the approach', async () => {
    const { turn, submit, decisions } = world(approach, hint)
    await turn({ event: 'message', text: 'I will print the greeting.' })
    await submit()

    const hints = (await decisions.list({ studentId: student })).filter(decision => decision.proposedMove === 'hint_level_1')
    // The log lists the newest decision first.
    expect(hints[0]).toMatchObject({ verdict: 'allow', ruledMove: 'hint_level_1' })
    expect(hints[1]).toMatchObject({ verdict: 'downgrade', ruledMove: 'continue_plan' })
  })

  it('shows the teacher the plan and the current step', async () => {
    const { turn, agents } = world(approach, hint)
    await turn({ event: 'message', text: 'I will print the greeting.' })

    const context = agents.exchanges.find(exchange => exchange.phase === 'propose')!.context as TeacherContext
    expect(context.plan).toMatchObject({
      revision: 1,
      approachAwaitingTry: true,
      steps: [{ kind: 'approach', done: true }, { kind: 'try', current: true }, { kind: 'exercise' }],
    })
  })

  it('marks a step done from the sandbox result, not from what the browser reported', async () => {
    const { turn, plans } = world([{ kind: 'exercise', ref: 'say_hello' }], hint)
    const state = await turn({
      event: 'submission',
      code: 'print("Hello")',
      results: [{ name: 'greeting for An', passed: true, expected: 'Hello, An', actual: 'Hello, An' }],
    })

    expect(state.learningPlan).toMatchObject({ steps: [{ done: false }], currentStep: 0 })
    expect(await plans.latest(student, 'getting_started')).toMatchObject({ revision: 1 })
  })
})

describe('checking in after a quiet period', () => {
  const checkIn: FakeAgentScript<TeacherContext> = { proposal: { type: 'continue_plan' }, text: 'How is the first step going?' }

  it('checks in once after three quiet minutes, and again only after activity', async () => {
    const { turn, agents, activity } = world(practise, checkIn)

    const first = await turn({ event: 'idle' })
    const again = await turn({ event: 'idle' })

    expect(first.conversation.at(-1)).toMatchObject({ author: 'teacher', approvedMove: 'continue_plan', text: 'How is the first step going?' })
    expect(again.conversation).toHaveLength(first.conversation.length)
    expect(agents.exchanges.filter(exchange => exchange.agent === 'teacher' && exchange.phase === 'propose')).toHaveLength(1)

    await activity.record({ studentId: student, courseId: 'intro_python', type: 'code_run', payload: { exerciseId: 'say_hello' } })
    const next = await turn({ event: 'idle' })
    expect(next.conversation.filter(message => message.approvedMove === 'continue_plan')).toHaveLength(2)
  })

  it('does not end the quiet period by going quiet again', async () => {
    const { turn, activity, agents } = world(practise, checkIn)
    await turn({ event: 'idle' })
    await activity.record({ studentId: student, courseId: 'intro_python', type: 'went_idle', payload: { moduleId: 'getting_started', exerciseId: 'say_hello' } })
    await turn({ event: 'idle' })

    expect(agents.exchanges.filter(exchange => exchange.agent === 'teacher' && exchange.phase === 'propose')).toHaveLength(1)
  })

  it('has the VerifyShield rule on the check-in like any other move', async () => {
    const { turn, decisions } = world(practise, checkIn)
    await turn({ event: 'idle' })

    expect(await decisions.list({ studentId: student })).toContainEqual(expect.objectContaining({
      proposedMove: 'continue_plan',
      verdict: 'allow',
    }))
  })

  it('stays quiet for a student who switched Teacher check-ins off', async () => {
    const { turn, agents } = world(practise, checkIn, true, { teacherCheckIns: false })
    const before = await turn({ event: 'open' })
    const exchanges = agents.exchanges.length
    const state = await turn({ event: 'idle' })

    expect(state.conversation).toEqual(before.conversation)
    expect(agents.exchanges).toHaveLength(exchanges)
  })

  it('checks in on the plan as before when the server flag is off, whatever the switch', async () => {
    const { turn } = world(practise, checkIn, true, { teacherCheckIns: false }, false)
    const state = await turn({ event: 'idle' })

    expect(state.conversation.at(-1)).toMatchObject({ author: 'teacher', approvedMove: 'continue_plan' })
  })

  it('has nothing to check in on when the module has no plan', async () => {
    const agents = createFakeAgents({ ...checkIn, plan: { type: 'propose_plan', steps: practise } })
    const conversation = createMemoryConversationStore({ [student]: 'An' })
    const options = { plans: createMemoryLearningPlanStore(), activity: createMemoryActivityLog() }
    const opened = await handleTurn({ sessionStudentId: student, body: { event: 'open' } }, conversation, agents, options)
    const state = await handleTurn({ sessionStudentId: student, body: { event: 'idle' } }, conversation, agents, options)

    expect(opened.learningPlan).toBeNull()
    expect(state.conversation).toEqual(opened.conversation)
    expect(state.learningPlan).toBeNull()
  })
})

describe('agreeing to the plan', () => {
  it('records plan_agreed and keeps the decision the plan came from', async () => {
    const { turn, plans, activity } = world(practise, revise, false)
    await turn({ event: 'open' })
    await plans.append(student, { ...(await plans.latest(student, 'getting_started'))!, revision: 2, decisionTurnId: '11111111-1111-4111-8111-111111111111' })
    await turn({ event: 'plan_start' })

    expect(activity.events).toContainEqual(expect.objectContaining({ type: 'plan_agreed', payload: { moduleId: 'getting_started' } }))
    expect(await plans.latest(student, 'getting_started')).toMatchObject({
      revision: 3,
      decisionTurnId: '11111111-1111-4111-8111-111111111111',
    })
  })
})
