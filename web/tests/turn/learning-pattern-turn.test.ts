import { describe, expect, it } from 'vitest'
import { createFakeAgents } from '../support/fake-agents'
import { createAgents } from '../../server/agents'
import type { LanguageModel, ProposalSchema } from '../../server/language-model'
import { createMemoryDecisionLogStore } from '../../server/storage/decision-log'
import { createMemoryEvidenceStore } from '../../server/student-model'
import { createFakeSandbox } from '../../server/sandbox'
import { handleTurn } from '../support/memory-turn'
import { createMemoryActivityLog } from '../../server/activity-recorder'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemorySubmissionStore } from '../../server/storage/submission-store'
import { createMemoryQuizAnswerStore } from '../../server/storage/quiz-answer-store'

const student = '6f1b0c1e-1111-4111-8111-111111111111'
const misquoted = 'def hello(name):\n    return Hello, name\n'
const correct = 'def hello(name):\n    return "Hello, " + name\n'
const results = [
  { name: 'greeting for An', passed: false, expected: 'Hello, An', actual: '' },
  { name: 'greeting for Mai', passed: false, expected: 'Hello, Mai', actual: '' },
  { name: 'greeting for world', passed: false, expected: 'Hello, world', actual: '' },
]

function store() {
  return createMemoryConversationStore({ [student]: 'An' })
}

function teacher() {
  return createFakeAgents({
    proposal: { type: 'answer_question', scope: 'getting_started' },
    text: 'A plain answer.',
  })
}

function submit(code: string, conversation = store(), options: Parameters<typeof handleTurn>[3] = {}) {
  return handleTurn({
    sessionStudentId: student,
    body: { event: 'submission', code, results },
  }, conversation, teacher(), {
    evidence: createMemoryEvidenceStore(),
    sandbox: createFakeSandbox({ outcome: 'checked', results }),
    submissions: createMemorySubmissionStore(),
    ...options,
  })
}

describe('the learning pattern in the turn', () => {
  it('counts a replayed submission once and a fresh submission separately', async () => {
    const evidence = createMemoryEvidenceStore()
    const submissions = createMemorySubmissionStore()
    const history = store()
    const request = { sessionStudentId: student, body: { event: 'submission', code: misquoted, results, attemptId: crypto.randomUUID(), moduleId: 'getting_started', exerciseId: 'say_hello' } }
    const options = { evidence, submissions, sandbox: createFakeSandbox({ outcome: 'checked', results }) }
    const first = await handleTurn(request, history, teacher(), options)
    const retry = await handleTurn(request, history, teacher(), options)
    expect(retry.courseRoadmap).toEqual(first.courseRoadmap)
    expect(retry.conversation).toEqual(first.conversation)
    expect(retry.weakSpots).toEqual([])
    expect(await evidence.forStudent(student)).toHaveLength(1)
    expect(await submissions.forStudent(student)).toHaveLength(1)
    await history.saveResumePoint(student, { moduleId: 'getting_started', exerciseId: 'join_words' })
    const stale = await handleTurn(request, history, teacher(), options)
    expect(stale.notice).toContain('The exercise changed')
    expect(await evidence.forStudent(student)).toHaveLength(1)
    await history.saveResumePoint(student, { moduleId: 'getting_started', exerciseId: 'say_hello' })
    const another = await handleTurn({ ...request, body: { ...request.body, attemptId: crypto.randomUUID() } }, history, teacher(), options)
    expect(another.weakSpots[0]).toContain('2 mistakes still open')
  })

  it('recovers the original checked submission when a retry follows an interrupted evidence write', async () => {
    const ledger = createMemoryEvidenceStore()
    const submissions = createMemorySubmissionStore()
    const history = store()
    const request = { sessionStudentId: student, body: { event: 'submission', code: misquoted, results, attemptId: crypto.randomUUID(), moduleId: 'getting_started', exerciseId: 'say_hello' } }
    const sandbox = createFakeSandbox({ outcome: 'checked', results })
    const broken = { ...ledger, append: async () => { throw new Error('Disconnected before evidence write') } }
    await expect(handleTurn(request, history, teacher(), { evidence: broken, submissions, sandbox })).rejects.toThrow('Disconnected')

    const passingSandbox = createFakeSandbox({ outcome: 'checked', results: results.map(result => ({ ...result, passed: true })) })
    await handleTurn(request, history, teacher(), { evidence: ledger, submissions, sandbox: passingSandbox })
    expect(await submissions.forStudent(student)).toHaveLength(1)
    expect(await ledger.forStudent(student)).toMatchObject([{ allPassed: false }])
  })

  it('recovers submission activity if the connection drops after the evidence was stored', async () => {
    const evidence = createMemoryEvidenceStore()
    const submissions = createMemorySubmissionStore()
    const activity = createMemoryActivityLog()
    const history = store()
    const request = { sessionStudentId: student, body: { event: 'submission', code: misquoted, results, attemptId: crypto.randomUUID(), moduleId: 'getting_started', exerciseId: 'say_hello' } }
    const options = { evidence, submissions, sandbox: createFakeSandbox({ outcome: 'checked', results }) }
    const interrupted = { ...activity, record: async () => { throw new Error('Disconnected before activity write') } }
    await expect(handleTurn(request, history, teacher(), { ...options, activity: interrupted })).rejects.toThrow('Disconnected')
    const replay = await handleTurn(request, history, teacher(), { ...options, activity })
    await handleTurn(request, history, teacher(), { ...options, activity })
    expect(replay.notice).toBe('0/3 tests passed')
    expect(await evidence.forStudent(student)).toHaveLength(1)
    expect(activity.events.filter(event => event.type === 'submitted')).toHaveLength(1)
  })

  it('lets a student retry a wrong quiz answer until it is right, each retry counting once', async () => {
    const quizAnswers = createMemoryQuizAnswerStore()
    const evidence = createMemoryEvidenceStore(quizAnswers.observationsForStudent)
    const history = store()
    const activity = createMemoryActivityLog()
    const options = { quizAnswers, evidence, activity }
    const body = { event: 'quiz_answer', moduleId: 'getting_started', questionId: 'print-text', choice: 2 }
    const answer = (quiz: typeof body & { practiceEventId?: string }) => handleTurn({ sessionStudentId: student, body: quiz }, history, teacher(), options)
    const firstAnswer = { ...body, firstAnswer: true }
    const first = await answer(firstAnswer)
    expect(first.workingArea.quiz[0]).toMatchObject({ canPractise: true, result: { correct: false, choice: 2 } })

    const wrong = { ...body, practiceEventId: crypto.randomUUID() }
    await answer(wrong)
    const retry = await answer(wrong)
    expect(retry.weakSpots[0]).toContain('2 mistakes still open')
    const fixed = await answer({ ...body, choice: 1, practiceEventId: crypto.randomUUID() })
    expect(fixed.weakSpots).toEqual([])
    expect(first.workingArea.quiz[0]?.result).toMatchObject({ choice: 2, correctIndex: null, explanation: null })
    expect(fixed.workingArea.quiz[0]).not.toHaveProperty('canPractise')
    expect(fixed.workingArea.quiz[0]?.result).toMatchObject({ choice: 1, correctIndex: 1, correct: true })
    expect((await answer(firstAnswer)).weakSpots).toEqual([])
    // The first answer, the wrong retry (sent twice, written once) and the right one.
    expect((await evidence.forStudent(student)).map(row => row.allPassed)).toEqual([false, false, true])
    // A question answered right takes no more retries.
    await answer({ ...body, choice: 0, practiceEventId: crypto.randomUUID() })
    expect(await evidence.forStudent(student)).toHaveLength(3)
    expect(activity.events.filter(event => event.payload.repeat)).toHaveLength(2)
  })

  it('shows the student their weak spots in plain words', async () => {
    const submissions = createMemorySubmissionStore()
    await submit(misquoted, store(), { submissions })
    const state = await submit(misquoted, store(), { submissions })

    expect(state.weakSpots).toEqual([
      'In Getting Started with Programming and Python: 2 mistakes still open, on the exercise "Say hello".',
    ])
  })

  it('gives one weak-spot card per weak module, with the failed targets named', async () => {
    const submissions = createMemorySubmissionStore()
    await submit(misquoted, store(), { submissions })
    const state = await submit(misquoted, store(), { submissions })

    expect(state.weakSpotCards).toEqual([{
      moduleId: 'getting_started',
      moduleName: 'Getting Started with Programming and Python',
      count: 2,
      targets: ['the exercise "Say hello"'],
    }])
  })

  it.each([
    { event: 'open' },
    { event: 'select_module', moduleId: 'getting_started' },
    { event: 'select_exercise', exerciseId: 'join_words' },
    { event: 'message', text: 'What is a program?' },
  ])('carries the weak-spot cards, matching the sentences, on a $event turn', async (body) => {
    const submissions = createMemorySubmissionStore()
    const conversation = store()
    await submit(misquoted, conversation, { submissions })
    await submit(misquoted, conversation, { submissions })

    const state = await handleTurn({ sessionStudentId: student, body }, conversation, teacher(), {
      evidence: createMemoryEvidenceStore(),
      submissions,
    })

    expect(state.weakSpotCards).toEqual([expect.objectContaining({ moduleId: 'getting_started', count: 2 })])
    expect(state.weakSpots).toEqual([
      'In Getting Started with Programming and Python: 2 mistakes still open, on the exercise "Say hello".',
    ])
  })

  it('shows no weak spots when the work shows none', async () => {
    const state = await submit(correct)

    expect(state.weakSpots).toEqual([])
    expect(state.weakSpotCards).toEqual([])
  })

  it('leaves mastery to the evidence, whatever the pattern found', async () => {
    const withFinding = await submit(misquoted)
    const withoutFinding = await submit(correct)

    expect(withoutFinding.courseRoadmap[0]?.mastery).toBe(withFinding.courseRoadmap[0]?.mastery)
  })

  it('records the pattern and the module on each decision the turn made', async () => {
    const decisions = createMemoryDecisionLogStore()

    await submit(misquoted, store(), { decisions })

    const recorded = await decisions.list({ studentId: student })
    expect(recorded).not.toEqual([])
    for (const decision of recorded) {
      expect(decision.moduleId).toBe('getting_started')
      expect(decision.learningPattern?.weakSpots).toEqual([])
      expect(decision.learningPattern).not.toHaveProperty('misconceptionSightings')
    }
  })

  it('reads the time on materials and the rung climbed into the pattern', async () => {
    let now = new Date('2026-11-19T10:00:00Z')
    const activity = createMemoryActivityLog(() => now)
    const decisions = createMemoryDecisionLogStore()
    await activity.record({
      studentId: student,
      courseId: 'intro_python',
      type: 'module_opened',
      payload: { moduleId: 'getting_started' },
    })
    now = new Date('2026-11-19T10:10:00Z')
    await activity.record({
      studentId: student,
      courseId: 'intro_python',
      type: 'mode_switched',
      payload: { mode: 'practice' },
    })
    const conversation = store()
    const agents = createFakeAgents({
      proposal: { type: 'hint_level_N', level: 1, scope: 'getting_started' },
      text: 'Look at the line before the loop.',
    })
    const hintTurn = () => handleTurn({
      sessionStudentId: student,
      body: { event: 'message', text: 'Give me the first hint.' },
    }, conversation, agents, { activity, decisions })
    // The first turn's snapshot is the pattern the Teacher saw: no rung yet.
    // The second turn reads the first turn's decision back into the pattern.
    await hintTurn()
    await hintTurn()

    const [decision] = await decisions.list({ studentId: student })
    expect(decision?.learningPattern?.hintRungs).toEqual([
      { moduleId: 'getting_started', rungs: [1] },
    ])
    expect(decision?.learningPattern?.materialsSeconds).toEqual([
      { moduleId: 'getting_started', seconds: 600 },
    ])
  })

  it('names the pattern to the Teacher in the propose prompt', async () => {
    const prompts: string[] = []
    const model: LanguageModel = {
      proposeMove: async () => null,
      proposeWithTools: async <Proposal>(_instructions: string, prompt: string, schema: ProposalSchema<Proposal>) => {
        prompts.push(prompt)
        return {
          proposal: schema.parse({ proposal: { type: 'answer_question', scope: 'getting_started' } }).proposal,
          ended: 'proposed' as const,
        }
      },
      async* streamReply() {
        yield 'A reply.'
      },
      async reply() {
        return 'A reply.'
      },
    }

    const submissions = createMemorySubmissionStore()
    const conversation = store()
    await submit(misquoted, conversation, { submissions })
    await submit(misquoted, conversation, { submissions })
    await handleTurn({
      sessionStudentId: student,
      body: { event: 'message', text: 'Why does print(Hello) fail?' },
    }, conversation, createAgents(model), {
      evidence: createMemoryEvidenceStore(),
      submissions,
    })

    expect(prompts[0]).toContain('Learning pattern')
    expect(prompts[0]).toContain('getting_started, 2 unresolved')
    expect(prompts[0]).not.toContain('Misconception')
  })
})
