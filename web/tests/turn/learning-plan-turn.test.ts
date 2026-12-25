import { describe, expect, it } from 'vitest'
import { createAgents } from '../../server/agents'
import { createFakeAgents } from '../support/fake-agents'
import { createMemoryActivityLog } from '../../server/activity-recorder'
import { weakSpotFor } from '../../server/learning-pattern'
import { planStepTitle } from '../../server/learning-plan'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryDecisionLogStore } from '../../server/storage/decision-log'
import { createMemoryLearningPlanStore } from '../../server/storage/learning-plan-store'
import { createMemorySubmissionStore } from '../../server/storage/submission-store'
import { createFakeSandbox } from '../../server/sandbox'
import { createMemoryEvidenceStore, createMemoryUnlockStore } from '../../server/student-model'
import { handleTurn } from '../support/memory-turn'

const student = '6f1b0c1e-2222-4222-8222-222222222222'
const planRequest = { event: 'plan_request', moduleId: 'getting_started' }

const failedResults = [
  { name: 'greeting for An', passed: false, expected: 'Hello, An', actual: '' },
  { name: 'greeting for Mai', passed: false, expected: 'Hello, Mai', actual: '' },
  { name: 'greeting for world', passed: false, expected: 'Hello, world', actual: '' },
]

const passedResults = failedResults.map(result => ({ ...result, passed: true, actual: result.expected }))

// A scripted Teacher that plans a review step for a weak spot and revises an agreed plan onto it.
function scripted() {
  return createFakeAgents({
    proposal: (context) => {
      if (context.plan?.agreed && context.plan.triggers.includes('repeated_mistakes')) {
        return { type: 'revise_plan', steps: [{ kind: 'review_mistakes', ref: '' }] }
      }
      return { type: 'explain_concept', scope: context.roadmap.find(module => module.current)?.id ?? 'out_of_course' }
    },
    plan: context => ({
      type: 'propose_plan',
      steps: [
        ...(weakSpotFor(context.learning.learningPattern, context.moduleId) ? [{ kind: 'review_mistakes' as const, ref: '' }] : []),
        { kind: 'materials', ref: '' },
        ...(context.exercises[0] ? [{ kind: 'exercise' as const, ref: context.exercises[0].id }] : []),
      ],
    }),
    text: 'A running total has to be created before the loop, so each pass can add to the same number.',
  })
}

const reviewTitle = planStepTitle({ kind: 'review_mistakes', ref: '' }, { materials: [], quiz: [], exercises: [] })

function submit(code: string, conversation = store(), options: Parameters<typeof handleTurn>[3] = {}) {
  return handleTurn({
    sessionStudentId: student,
    body: { event: 'submission', code, results: failedResults },
  }, conversation, scripted(), {
    evidence: createMemoryEvidenceStore(),
    sandbox: createFakeSandbox({ outcome: 'checked', results: failedResults }),
    submissions: createMemorySubmissionStore(),
    ...options,
  })
}

function store() {
  return createMemoryConversationStore({ [student]: 'An' })
}

// The plan the scripted Teacher proposes: the materials, then the module's first exercise.
function plans() {
  return createMemoryLearningPlanStore()
}

function agents(proposal: Parameters<typeof createFakeAgents>[0]['proposal'] = { type: 'answer_question', scope: 'getting_started' }) {
  return createFakeAgents({
    proposal,
    text: 'Start with the materials.',
    plan: context => ({
      type: 'propose_plan',
      steps: [
        { kind: 'materials', ref: '' },
        { kind: 'exercise', ref: context.exercises[0]!.id },
      ],
    }),
  })
}

function requestPlan(conversation = store(), options: Parameters<typeof handleTurn>[3] = {}) {
  return handleTurn({ sessionStudentId: student, body: planRequest }, conversation, agents(), {
    plans: plans(),
    ...options,
  })
}

describe('the learning plan in the turn', () => {
  it('opens and selects a module without proposing a plan', async () => {
    const conversation = store()
    const teacher = agents()
    const decisions = createMemoryDecisionLogStore()
    const options = { plans: plans(), decisions }
    const opened = await handleTurn({ sessionStudentId: student, body: { event: 'open' } }, conversation, teacher, options)
    const selected = await handleTurn({
      sessionStudentId: student, body: { event: 'select_module', moduleId: 'getting_started' },
    }, conversation, teacher, options)

    expect(opened.learningPlan).toBeNull()
    expect(selected.learningPlan).toBeNull()
    expect(await decisions.list({ studentId: student })).not.toContainEqual(expect.objectContaining({ proposedMove: 'propose_plan' }))
  })

  it('shows a first plan after the student asks from the panel', async () => {
    const state = await requestPlan()

    expect(state.learningPlan).toMatchObject({
      moduleId: 'getting_started',
      revision: 1,
      agreed: false,
      currentStep: 0,
      steps: [
        { id: 'materials', title: 'Read the module materials', current: true },
        { id: expect.stringMatching(/^exercise:/), current: false },
      ],
    })
  })

  it('proposes a first plan after a verified failure even when the browser reported a pass', async () => {
    const state = await handleTurn({
      sessionStudentId: student,
      body: { event: 'submission', code: 'print(Hello)', results: passedResults },
    }, store(), agents(), { plans: plans(), sandbox: createFakeSandbox({ outcome: 'checked', results: failedResults }) })

    expect(state.learningPlan).toMatchObject({ moduleId: 'getting_started', revision: 1, agreed: false })
  })

  it('proposes a first plan grounded in the wrong quiz answer', async () => {
    const findingId = 'quiz:getting_started:question:print-text'
    const reason = 'Review the question about printing text.'
    const teacher = createAgents({
      async proposeMove(_instructions, prompt, schema) {
        const step = { kind: 'quiz', ref: 'print-text' }
        return schema.parse({
          proposal: {
            type: 'propose_plan',
            steps: [prompt.includes(findingId) ? { ...step, reason: { findingId, text: reason } } : step],
          },
        }).proposal
      },
      async proposeWithTools() { return { proposal: null, ended: 'stopped' } },
      async *streamReply() { yield 'Review the quiz.' },
    })
    const state = await handleTurn({
      sessionStudentId: student,
      body: { event: 'quiz_answer', moduleId: 'getting_started', questionId: 'print-text', choice: 0 },
    }, store(), teacher, { plans: plans() })

    expect(state.learningPlan).toMatchObject({
      moduleId: 'getting_started', revision: 1, agreed: false,
      steps: [{ id: 'quiz:print-text', reason }],
    })
  })

  it('proposes a first plan when the student asks the Teacher in chat', async () => {
    const state = await handleTurn({
      sessionStudentId: student, body: { event: 'message', text: 'Can you make me a learning plan for this module before I move on to loops?' },
    }, store(), agents({ type: 'request_plan', scope: 'getting_started' }), { plans: plans() })

    expect(state.learningPlan).toMatchObject({ moduleId: 'getting_started', revision: 1, agreed: false })
    expect(state.conversation.at(-1)).toMatchObject({ author: 'teacher', text: 'I added a learning plan to the Learn panel.' })
  })

  it('redirects a chat request for a locked module without creating a plan', async () => {
    const state = await handleTurn({
      sessionStudentId: student, body: { event: 'message', text: 'Can I get a learning plan for loops?' },
    }, store(), agents({ type: 'request_plan', scope: 'loops' }), { plans: plans() })

    expect(state.learningPlan).toBeNull()
    expect(state.conversation.at(-1)).toMatchObject({ author: 'teacher', approvedMove: 'redirect_to_module' })
  })

  it('directs the student to an unlocked module when the chat request is for that module', async () => {
    const conversation = store()
    await conversation.saveResumePoint(student, { moduleId: 'getting_started', exerciseId: 'say_hello' })
    const unlocks = createMemoryUnlockStore()
    await unlocks.record(student, ['getting_started', 'variables'])

    const state = await handleTurn({
      sessionStudentId: student, body: { event: 'message', text: 'Can you help me plan my Variables module?' },
    }, conversation, agents({ type: 'request_plan', scope: 'variables' }), { plans: plans(), unlocks })

    expect(state.learningPlan).toBeNull()
    expect(state.conversation.at(-1)?.text).toBe('Open Variables, Data Types, and Operators and ask for a learning plan there.')
  })

  it.each([
    ['out_of_course', /^That's outside this course\./],
    ['invented', /^That's outside this course\./],
    ['loops', /^That's part of Module \d+: /],
  ])('never sends the student to %s for a plan with the scope rules off', async (scope, text) => {
    const state = await handleTurn({
      sessionStudentId: student, body: { event: 'message', text: 'Can you make me a learning plan?' },
    }, store(), agents({ type: 'request_plan', scope }), {
      plans: plans(), ruleSettings: { disabledRules: ['scope_in_course', 'scope_requires_unlocked_module'], hintStep: 1 },
    })

    expect(state.learningPlan).toBeNull()
    expect(state.conversation.at(-1)?.text).toMatch(text)
  })

  it('leaves the module without a plan when the student passes every exercise at first try', async () => {
    const conversation = store()
    const teacher = agents()
    const options = {
      plans: plans(), evidence: createMemoryEvidenceStore(), submissions: createMemorySubmissionStore(),
      sandbox: createFakeSandbox({ outcome: 'checked', results: passedResults }),
    }
    const turn = (body: object) => handleTurn({ sessionStudentId: student, body }, conversation, teacher, options)
    await turn({ event: 'open' })
    const quiz = await turn({ event: 'quiz_answer', moduleId: 'getting_started', questionId: 'print-text', choice: 1 })
    expect(quiz.learningPlan).toBeNull()
    for (const exerciseId of ['say_hello', 'join_words']) {
      await turn({ event: 'select_exercise', exerciseId })
      const submitted = await turn({ event: 'submission', code: 'print("Hello")', results: failedResults })
      expect(submitted.learningPlan).toBeNull()
    }
    expect(await options.plans.latest(student, 'getting_started')).toBeNull()
  })

  it('shows no plan when no plan store is wired', async () => {
    const state = await handleTurn({ sessionStudentId: student, body: planRequest }, store(), agents(), {})

    expect(state.learningPlan).toBeNull()
  })

  it('reads the plan back when the student reopens the module', async () => {
    const conversation = store()
    const planStore = plans()
    const teacher = agents()
    const options = { plans: planStore }

    const first = await handleTurn({ sessionStudentId: student, body: planRequest }, conversation, teacher, options)
    const again = await handleTurn({ sessionStudentId: student, body: { event: 'open' } }, conversation, teacher, options)

    expect(again.learningPlan).toEqual(first.learningPlan)
    expect(await planStore.latest(student, 'getting_started')).toMatchObject({ revision: 1, agreedAt: null })
  })

  it('returns the same first revision to simultaneous panel requests', async () => {
    const conversation = store()
    const options = { plans: plans() }
    const [first, second] = await Promise.all([
      requestPlan(conversation, options),
      requestPlan(conversation, options),
    ])

    expect(first.learningPlan).toMatchObject({ revision: 1 })
    expect(second.learningPlan).toEqual(first.learningPlan)
  })

  it('records agreement as a new revision, keeping the first one', async () => {
    const conversation = store()
    const planStore = plans()
    const teacher = agents()
    await handleTurn({
      sessionStudentId: student,
      body: planRequest,
    }, conversation, teacher, { plans: planStore })

    const state = await handleTurn({
      sessionStudentId: student,
      body: { event: 'plan_start' },
    }, conversation, teacher, { plans: planStore, now: () => new Date('2026-11-19T10:00:00Z') })

    expect(state.learningPlan).toMatchObject({ revision: 2, agreed: true })
    expect(await planStore.latest(student, 'getting_started')).toMatchObject({
      revision: 2,
      agreedAt: '2026-11-19T10:00:00.000Z',
    })
  })

  it('keeps the agreed plan and its current step when the student comes back', async () => {
    const conversation = store()
    const planStore = plans()
    const teacher = agents()
    await handleTurn({ sessionStudentId: student, body: planRequest }, conversation, teacher, { plans: planStore })
    await handleTurn({ sessionStudentId: student, body: { event: 'plan_start' } }, conversation, teacher, { plans: planStore })

    const returned = await handleTurn({ sessionStudentId: student, body: { event: 'open' } }, store(), teacher, { plans: planStore })

    expect(returned.learningPlan).toMatchObject({ revision: 2, agreed: true, currentStep: 0 })
  })

  it('changes no mastery by proposing or agreeing to a plan', async () => {
    const conversation = store()
    const planStore = plans()
    const teacher = agents()
    const opened = await handleTurn({ sessionStudentId: student, body: planRequest }, conversation, teacher, { plans: planStore })
    const started = await handleTurn({ sessionStudentId: student, body: { event: 'plan_start' } }, conversation, teacher, { plans: planStore })

    expect(started.courseRoadmap.map(module => module.mastery))
      .toEqual(opened.courseRoadmap.map(module => module.mastery))
  })

  it('records the plan decision in the log', async () => {
    const decisions = createMemoryDecisionLogStore()

    await requestPlan(store(), { decisions })

    const recorded = await decisions.list({ studentId: student })
    expect(recorded).toEqual(expect.arrayContaining([
      expect.objectContaining({ proposedMove: 'propose_plan', moduleId: 'getting_started' }),
    ]))
  })

  it('starting a module with no plan changes nothing', async () => {
    const state = await handleTurn({ sessionStudentId: student, body: { event: 'plan_start' } }, store(), agents(), { plans: plans() })

    expect(state.learningPlan).toBeNull()
  })

  it('stores a plan with no steps when the VerifyShield is off', async () => {
    const teacher = createFakeAgents({
      proposal: { type: 'answer_question', scope: 'getting_started' },
      text: 'Start with the materials.',
      plan: { type: 'propose_plan', steps: [] },
    })
    const planStore = plans()

    const state = await handleTurn(
      { sessionStudentId: student, body: planRequest },
      store(),
      teacher,
      { plans: planStore, verifyShieldOn: false },
    )

    expect(state.learningPlan).toMatchObject({ revision: 1, steps: [] })
    expect(await planStore.latest(student, 'getting_started')).toMatchObject({ revision: 1, agreedAt: null })
  })

  it('offers the review mistakes step first when the module is a weak spot', async () => {
    const activity = createMemoryActivityLog()
    for (let count = 0; count < 2; count += 1) {
      await activity.record({
        studentId: student,
        courseId: 'intro_python',
        type: 'run_finished',
        payload: { exerciseId: 'say_hello', outcome: 'failed' },
      })
    }
    const teacher = scripted()

    const state = await handleTurn(
      { sessionStudentId: student, body: planRequest },
      store(),
      teacher,
      { plans: plans(), activity },
    )

    expect(state.learningPlan).toMatchObject({
      revision: 1,
      steps: [
        { id: 'review_mistakes', title: reviewTitle, current: true, done: false },
        { id: 'materials', current: false },
        { id: expect.stringMatching(/^exercise:/), current: false },
      ],
    })
  })

  it('revises the agreed plan onto the review step once the module becomes a weak spot', async () => {
    const conversation = store()
    const planStore = plans()
    const teacher = scripted()
    const submissions = createMemorySubmissionStore()
    const evidence = createMemoryEvidenceStore()
    const options = { plans: planStore, submissions, evidence, sandbox: createFakeSandbox({ outcome: 'checked', results: failedResults }) }

    await handleTurn({ sessionStudentId: student, body: planRequest }, conversation, teacher, options)
    await handleTurn({ sessionStudentId: student, body: { event: 'plan_start' } }, conversation, teacher, options)
    await submit('print(Hello)', conversation, options)
    await submit('print(Hello)', conversation, options)

    const state = await handleTurn({
      sessionStudentId: student,
      body: { event: 'message', text: 'What should I do next?' },
    }, conversation, teacher, options)

    expect(await planStore.latest(student, 'getting_started')).toMatchObject({
      revision: 3,
      trigger: expect.stringContaining('repeated_mistakes'),
      steps: [{ kind: 'review_mistakes', ref: '' }],
    })
    expect(state.learningPlan).toMatchObject({
      revision: 3,
      agreed: true,
      currentStep: 0,
      steps: [{ id: 'review_mistakes', title: reviewTitle, current: true, done: false }],
    })
  })

  it('marks the review step done once the module is no longer a weak spot', async () => {
    const conversation = store()
    const planStore = plans()
    const teacher = scripted()
    const submissions = createMemorySubmissionStore()
    const evidence = createMemoryEvidenceStore()
    const failing = { plans: planStore, submissions, evidence, sandbox: createFakeSandbox({ outcome: 'checked', results: failedResults }) }

    await handleTurn({ sessionStudentId: student, body: planRequest }, conversation, teacher, failing)
    await handleTurn({ sessionStudentId: student, body: { event: 'plan_start' } }, conversation, teacher, failing)
    await submit('print(Hello)', conversation, failing)
    await submit('print(Hello)', conversation, failing)
    await handleTurn({ sessionStudentId: student, body: { event: 'message', text: 'What should I do next?' } }, conversation, teacher, failing)

    const state = await handleTurn({
      sessionStudentId: student,
      body: { event: 'submission', code: 'def hello(name):\n    return "Hello, " + name\n', results: passedResults },
    }, conversation, teacher, { ...failing, sandbox: createFakeSandbox({ outcome: 'checked', results: passedResults }) })

    expect(state.weakSpots).toEqual([])
    expect(state.learningPlan).toMatchObject({
      revision: 3,
      steps: [{ id: 'review_mistakes', title: reviewTitle, done: true, current: false }],
    })
  })

  it('drops the review step when the module is not a weak spot', async () => {
    const teacher = createFakeAgents({
      proposal: { type: 'answer_question', scope: 'getting_started' },
      text: 'Start with the materials.',
      plan: {
        type: 'propose_plan',
        steps: [
          { kind: 'review_mistakes', ref: '' },
          { kind: 'materials', ref: '' },
        ],
      },
    })
    const decisions = createMemoryDecisionLogStore()

    const state = await handleTurn(
      { sessionStudentId: student, body: planRequest },
      store(),
      teacher,
      { plans: plans(), decisions },
    )

    expect(state.learningPlan).toMatchObject({ revision: 1, steps: [{ id: 'materials' }] })
    expect(await decisions.list({ studentId: student })).toContainEqual(expect.objectContaining({
      proposedMove: 'propose_plan',
      verdict: 'downgrade',
      ruleId: 'plan_steps_in_module',
    }))
  })

  it('never proposes a plan in a preview', async () => {    const planStore = plans()
    const teacher = agents()

    const state = await handleTurn({
      sessionStudentId: student,
      body: { event: 'preview_module', moduleId: 'getting_started' },
    }, store(), teacher, { plans: planStore })

    expect(state.learningPlan).toBeNull()
    expect(teacher.exchanges.filter(exchange => exchange.phase === 'plan')).toHaveLength(0)
    expect(await planStore.latest(student, 'getting_started')).toBeNull()
  })

  describe('the Planning brief', () => {
    async function withMistakes() {
      const activity = createMemoryActivityLog()
      for (let count = 0; count < 2; count += 1) {
        await activity.record({
          studentId: student,
          courseId: 'intro_python',
          type: 'run_finished',
          payload: { exerciseId: 'say_hello', outcome: 'failed' },
        })
      }
      return activity
    }

    it('is written by the Co-learner before the Teacher proposes the first plan', async () => {
      const decisions = createMemoryDecisionLogStore()

      await requestPlan(store(), { decisions })

      const recorded = await decisions.list({ studentId: student })
      // The log lists the newest decision first, so the plan comes before the brief it followed.
      const plan = recorded.findIndex(decision => decision.proposedMove === 'propose_plan')
      const brief = recorded.findIndex(decision => decision.proposedMove === 'planning_brief')
      expect(plan).toBeGreaterThanOrEqual(0)
      expect(brief).toBeGreaterThan(plan)
      expect(recorded[brief]).toMatchObject({
        agent: 'co_learner',
        moduleId: 'getting_started',
        verdict: 'allow',
        ruleId: 'planning_brief_records',
        reasonCode: 'BRIEF_FROM_RECORDS',
        brief: { findings: expect.any(Array), records: expect.any(Array) },
      })
    })

    it('is not written by an ordinary chat turn', async () => {
      const conversation = store()
      const decisions = createMemoryDecisionLogStore()
      await handleTurn({ sessionStudentId: student, body: { event: 'open' } }, conversation, agents(), { plans: plans(), decisions })
      const briefsBefore = (await decisions.list({ studentId: student }))
        .filter(decision => decision.proposedMove === 'planning_brief').length

      await handleTurn(
        { sessionStudentId: student, body: { event: 'message', text: 'How does this work?' } },
        conversation,
        agents(),
        { plans: plans(), decisions },
      )

      const briefsAfter = (await decisions.list({ studentId: student }))
        .filter(decision => decision.proposedMove === 'planning_brief').length
      expect(briefsBefore).toBe(0)
      expect(briefsAfter).toBe(briefsBefore)
    })

    it('carries a finding from an earlier unlocked module into a later module brief, naming that module', async () => {
      const activity = await withMistakes()
      const unlocks = createMemoryUnlockStore()
      await unlocks.record(student, ['variables'])
      const decisions = createMemoryDecisionLogStore()
      const conversation = store()
      const options = { plans: plans(), activity, unlocks, decisions }

      await handleTurn({ sessionStudentId: student, body: { event: 'open' } }, conversation, agents(), options)
      await handleTurn({
        sessionStudentId: student,
        body: { event: 'select_module', moduleId: 'variables' },
      }, conversation, agents(), options)
      await handleTurn({
        sessionStudentId: student,
        body: { event: 'plan_request', moduleId: 'variables' },
      }, conversation, agents(), options)

      const later = (await decisions.list({ studentId: student }))
        .find(decision => decision.proposedMove === 'planning_brief' && decision.moduleId === 'variables')
      expect(later?.brief?.findings).toContainEqual(expect.objectContaining({
        id: 'mistake:getting_started:exercise:say_hello',
        moduleId: 'getting_started',
        text: expect.stringContaining('Getting Started with Programming and Python'),
      }))
    })

    it('shows each step the sentence it was kept for and stores the reason with the plan', async () => {
      const activity = await withMistakes()
      const planStore = plans()
      const decisions = createMemoryDecisionLogStore()
      const reason = { findingId: 'mistake:getting_started:exercise:say_hello', text: 'Say hello was missed twice.' }
      const teacher = createFakeAgents({
        proposal: { type: 'answer_question', scope: 'getting_started' },
        text: 'Start with the materials.',
        plan: {
          type: 'propose_plan',
          steps: [
            { kind: 'materials', ref: '' },
            { kind: 'exercise', ref: 'say_hello', reason },
          ],
        },
      })

      const state = await handleTurn(
        { sessionStudentId: student, body: planRequest },
        store(),
        teacher,
        { plans: planStore, activity, decisions },
      )

      expect(state.learningPlan).toMatchObject({
        revision: 1,
        steps: [
          { id: 'materials', reason: null },
          { id: 'exercise:say_hello', reason: 'Say hello was missed twice.' },
        ],
      })
      expect(await planStore.latest(student, 'getting_started')).toMatchObject({
        revision: 1,
        steps: [{ kind: 'materials', ref: '' }, { kind: 'exercise', ref: 'say_hello', reason }],
      })
      expect(await decisions.list({ studentId: student })).toContainEqual(expect.objectContaining({
        proposedMove: 'propose_plan',
        verdict: 'allow',
      }))
    })

    it('keeps a step reason when the student starts the plan', async () => {
      const activity = await withMistakes()
      const planStore = plans()
      const reason = { findingId: 'mistake:getting_started:exercise:say_hello', text: 'Say hello was missed twice.' }
      const teacher = createFakeAgents({
        proposal: { type: 'answer_question', scope: 'getting_started' },
        text: 'Start with the materials.',
        plan: { type: 'propose_plan', steps: [{ kind: 'exercise', ref: 'say_hello', reason }] },
      })
      const conversation = store()
      const options = { plans: planStore, activity }

      await handleTurn({ sessionStudentId: student, body: planRequest }, conversation, teacher, options)
      const state = await handleTurn({ sessionStudentId: student, body: { event: 'plan_start' } }, conversation, teacher, options)

      expect(await planStore.latest(student, 'getting_started')).toMatchObject({
        revision: 2,
        steps: [{ kind: 'exercise', ref: 'say_hello', reason }],
      })
      expect(state.learningPlan).toMatchObject({
        revision: 2,
        steps: [{ id: 'exercise:say_hello', reason: 'Say hello was missed twice.' }],
      })
    })
  })
})
