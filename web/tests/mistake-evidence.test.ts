import { describe, expect, it } from 'vitest'
import { createAgents, createFakeAgents } from '../server/agents'
import type { LanguageModel, ProposalSchema } from '../server/language-model'
import { createMemoryConversationStore } from '../server/storage/conversation-store'
import { createMemorySubmissionStore } from '../server/storage/submission-store'
import { createFakeSandbox } from '../server/sandbox'
import { createMemoryEvidenceStore } from '../server/student-model'
import { handleTurn } from '../server/turn/handle-turn'
import { courseFromSpec, defaultCourseId, pythonCourseSpec } from '../server/course'
import { createMemoryCourseStore } from '../server/storage/course-store'

const student = '6f1b0c1e-1111-4111-8111-111111111111'
const misquoted = 'def hello(name):\n    return Hello, name\n'
const correct = 'def hello(name):\n    return "Hello, " + name\n'
const results = [
  { name: 'greeting for An', passed: false, expected: 'Hello, An', actual: '' },
  { name: 'greeting for Mai', passed: false, expected: 'Hello, Mai', actual: '' },
  { name: 'greeting for world', passed: false, expected: 'Hello, world', actual: '' },
]
const passing = results.map(result => ({ ...result, passed: true, actual: result.expected }))

function store() {
  return createMemoryConversationStore({ [student]: 'An' })
}

function explainingTeacher(deskmate?: Parameters<typeof createFakeAgents>[1]) {
  return createFakeAgents({
    proposal: { type: 'explain_mistake', scope: 'getting_started' },
    text: 'The words need quotes around them.',
  }, deskmate)
}

function submit(
  code: string,
  reported = results,
  submissions = createMemorySubmissionStore(),
  conversation = store(),
  agents = explainingTeacher(),
) {
  return handleTurn({
    sessionStudentId: student,
    body: { event: 'submission', code, results: reported },
  }, conversation, agents, {
    evidence: createMemoryEvidenceStore(),
    submissions,
    sandbox: createFakeSandbox({ outcome: 'checked', results: reported }),
  })
}

function message(conversation = store(), options: Parameters<typeof handleTurn>[3] = {}, agents = explainingTeacher()) {
  return handleTurn({
    sessionStudentId: student,
    body: { event: 'message', text: 'Why does print(Hello) fail?' },
  }, conversation, agents, options)
}

function quiz(choice: number, options: Parameters<typeof handleTurn>[3] = {}, agents = explainingTeacher()) {
  return handleTurn({
    sessionStudentId: student,
    body: { event: 'quiz_answer', moduleId: 'getting_started', questionId: 'print-text', choice },
  }, store(), agents, options)
}

function promptRecorder() {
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
  return { prompts, agents: createAgents(model) }
}

function courseWithFeedback() {
  const spec = structuredClone(pythonCourseSpec)
  const module = spec.modules.find(module => module.id === 'getting_started')
  const exercise = module?.content?.exercises.find(exercise => exercise.id === 'say_hello')
  const question = module?.content?.quiz.find(question => question.id === 'print-text')
  if (!exercise || !question) throw new Error('The fixture course changed.')
  exercise.tests[1].feedback = 'The space belongs inside the quotes.'
  question.choiceFeedback = { 0: 'Quotes make the text literal.' }
  return createMemoryCourseStore([courseFromSpec(spec)])
}

describe('an explain_mistake proposal', () => {
  it('stands when the code submitted this turn has a failed test', async () => {
    const state = await submit(misquoted)

    expect(state.trace?.agents[0]).toMatchObject({
      agent: 'teacher',
      proposal: 'explain_mistake',
      verdict: { decision: 'allow', reasonCode: 'ROLE_PERMITTED' },
    })
    expect(state.conversation.at(-1)).toMatchObject({
      author: 'teacher',
      approvedMove: 'explain_mistake',
      text: 'The words need quotes around them.',
    })
  })

  it('becomes an ordinary answer when the failed test is only in an earlier turn', async () => {
    const conversation = store()
    const submissions = createMemorySubmissionStore()
    await submit(misquoted, results, submissions, conversation)

    const state = await message(conversation, { evidence: createMemoryEvidenceStore(), submissions })

    expect(state.trace?.agents[0]).toMatchObject({
      verdict: {
        decision: 'downgrade',
        ruleId: 'mistake_shown',
        reasonCode: 'MISTAKE_NOT_SHOWN',
      },
    })
    expect(state.conversation.at(-1)?.approvedMove).toBe('answer_question')
  })

  it('stands when the quiz answer made this turn is wrong', async () => {
    const state = await quiz(0)

    expect(state.trace?.agents[0]).toMatchObject({
      verdict: { decision: 'allow' },
    })
    expect(state.conversation.at(-1)?.approvedMove).toBe('explain_mistake')
  })

  it('calls no agent on a right quiz answer, so no mistake claim is made', async () => {
    const agents = explainingTeacher()
    const state = await handleTurn({
      sessionStudentId: student,
      body: { event: 'quiz_answer', moduleId: 'getting_started', questionId: 'print-text', choice: 1 },
    }, store(), agents)

    expect(agents.exchanges).toEqual([])
    expect(state.conversation.at(-1)?.approvedMove).toBeNull()
  })

  it('becomes an ordinary answer when the code submitted this turn passes every test', async () => {
    const state = await submit(correct, passing)

    expect(state.trace?.agents[0]).toMatchObject({
      verdict: { decision: 'downgrade', reasonCode: 'MISTAKE_NOT_SHOWN' },
    })
  })

  it('becomes an ordinary answer on a turn that shows no mistake', async () => {
    const state = await message()

    expect(state.trace?.agents[0]).toMatchObject({
      agent: 'teacher',
      proposal: 'explain_mistake',
      verdict: {
        decision: 'downgrade',
        ruleId: 'mistake_shown',
        reasonCode: 'MISTAKE_NOT_SHOWN',
      },
    })
    expect(state.conversation.at(-1)).toMatchObject({
      author: 'teacher',
      approvedMove: 'answer_question',
      text: 'The words need quotes around them.',
    })
  })

  it('does not count a classmate\'s diagnosis as the turn\'s mistake', async () => {
    const state = await message(store(), {}, explainingTeacher({
      proposal: { type: 'share_confusion' },
      text: 'Me too, I do not get it either.',
    }))

    expect(state.trace?.agents[0]).toMatchObject({
      verdict: { decision: 'downgrade', reasonCode: 'MISTAKE_NOT_SHOWN' },
    })
    expect(state.conversation.at(-1)?.approvedMove).toBe('answer_question')
  })

  it('stands with the VerifyShield off, as the shield rules on no claim', async () => {
    const state = await message(store(), { verifyShieldOn: false })

    expect(state.trace?.agents[0]).toMatchObject({
      verdict: { decision: 'allow' },
    })
    expect(state.conversation.at(-1)?.approvedMove).toBe('explain_mistake')
  })
})

describe('the lecturer\'s feedback in the Teacher prompt', () => {
  it('shows the feedback for the failed test the student just submitted', async () => {
    const { prompts, agents } = promptRecorder()

    await handleTurn({
      sessionStudentId: student,
      body: { event: 'submission', code: misquoted, results },
    }, store(), agents, {
      evidence: createMemoryEvidenceStore(),
      sandbox: createFakeSandbox({ outcome: 'checked', results }),
      courses: courseWithFeedback(),
      courseId: defaultCourseId,
    })

    expect(prompts[0]).toContain('greeting for Mai: expected Hello, Mai; lecturer feedback: The space belongs inside the quotes.')
    expect(prompts[0]?.match(/lecturer feedback/g)).toHaveLength(1)
  })

  it('shows the feedback for the wrong quiz choice the student just made', async () => {
    const { prompts, agents } = promptRecorder()

    await handleTurn({
      sessionStudentId: student,
      body: { event: 'quiz_answer', moduleId: 'getting_started', questionId: 'print-text', choice: 0 },
    }, store(), agents, {
      courses: courseWithFeedback(),
      courseId: defaultCourseId,
    })

    expect(prompts[0]).toContain('lecturer feedback on their choice: Quotes make the text literal.')
    expect(prompts[0]?.match(/lecturer feedback on their choice/g)).toHaveLength(1)
  })

  it('shows no feedback for a test that passed', async () => {
    const { prompts, agents } = promptRecorder()

    await handleTurn({
      sessionStudentId: student,
      body: { event: 'submission', code: correct, results: passing },
    }, store(), agents, {
      evidence: createMemoryEvidenceStore(),
      sandbox: createFakeSandbox({ outcome: 'checked', results: passing }),
      courses: courseWithFeedback(),
      courseId: defaultCourseId,
    })

    expect(prompts[0]).not.toContain('lecturer feedback:')
  })

  it('invents no feedback where the lecturer wrote none', async () => {
    const { prompts, agents } = promptRecorder()

    await handleTurn({
      sessionStudentId: student,
      body: { event: 'submission', code: misquoted, results },
    }, store(), agents, {
      evidence: createMemoryEvidenceStore(),
      sandbox: createFakeSandbox({ outcome: 'checked', results }),
    })

    expect(prompts[0]).not.toContain('lecturer feedback')
  })
})
