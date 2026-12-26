import { describe, expect, it, vi } from 'vitest'
import { createFakeAgents } from '../support/fake-agents'
import type { Agents, Move } from '../../server/agents'
import { courseFromSpec, defaultCourseId, pythonCourseSpec } from '../../server/course'
import { createMemoryPassageSearch, type PassageSearch } from '../../server/passage-search'
import { createMemoryConversationStore, type ConversationStore } from '../../server/storage/conversation-store'
import { createMemoryCourseStore } from '../../server/storage/course-store'
import { createMemoryDecisionLogStore } from '../../server/storage/decision-log'
import { createMemoryQuizAnswerStore } from '../../server/storage/quiz-answer-store'
import { createMemorySubmissionStore } from '../../server/storage/submission-store'
import { createMemoryTeacherRunLog } from '../../server/storage/teacher-run-log'
import { streamTurn, type TurnOptions } from '../support/memory-turn'
import { createFakeSandbox } from '../../server/sandbox'
import { ruleResponsePackage } from '../../server/verify-shield'

const student = '6f1b0c1e-5555-4555-8555-555555555555'
const moduleId = 'getting_started'
const fallback = 'The Teacher agent could not answer just now. Please try again.'
// A line of say_hello's reference solution.
const leak = 'Write it as: return "Hello, " + name'
const question = 'What does the print statement do on the screen?'
const retrieval = { k: 5, threshold: 3, maxRewrites: 2, maxPassages: 3 }

async function corpus(): Promise<PassageSearch> {
  const search = createMemoryPassageSearch()
  await search.indexDocument({ id: 'think-python', courseId: defaultCourseId, title: 'Think Python' }, [
    { text: 'A print statement displays a value on the screen. The print function writes its argument.', section: '1.3 The first program', page: 4 },
  ])
  return search
}

function setup(text: string, options: { proposal?: Move, reading?: { passageId: string } | null, extra?: Partial<TurnOptions>, agents?: Agents } = {}) {
  const agents = options.agents ?? createFakeAgents({ proposal: options.proposal ?? { type: 'answer_question', scope: moduleId }, text, reading: options.reading })
  const store: ConversationStore = createMemoryConversationStore({ [student]: 'An' })
  const decisions = createMemoryDecisionLogStore()
  const teacherRuns = createMemoryTeacherRunLog()
  const quizAnswers = createMemoryQuizAnswerStore()
  const courses = createMemoryCourseStore([courseFromSpec(structuredClone(pythonCourseSpec))])
  const send = (body: unknown) => Array.fromAsync(streamTurn({ sessionStudentId: student, body }, store, agents, {
    decisions, teacherRuns, quizAnswers, courses, ...options.extra,
  }))
  const stored = async () => (await store.messages(student, moduleId)).filter(message => message.author === 'teacher')
  return { send, stored, decisions, teacherRuns }
}

describe('the Teacher\'s answer to a student message is checked whole before release', () => {
  it('shows a checking stage, then the approved reply as one text event', async () => {
    const turn = setup('Print shows a value on the screen.')
    const events = await turn.send({ event: 'message', text: 'How does print work?' })
    const texts = events.filter(event => event.type === 'text')
    expect(texts).toEqual([{ type: 'text', author: 'teacher', delta: 'Print shows a value on the screen.' }])
    const checking = events.findIndex(event => event.type === 'progress' && event.stage === 'checking')
    expect(checking).toBeGreaterThanOrEqual(0)
    expect(checking).toBeLessThan(events.indexOf(texts[0]!))
    expect((await turn.stored()).map(message => message.text)).toEqual(['Print shows a value on the screen.'])
    const decision = (await turn.decisions.list()).find(record => record.agent === 'teacher' && record.proposedMove === 'answer_question')!
    expect(decision.ruleChecks).toContainEqual({ ruleId: 'solution_disclosure', passed: true, reasonCode: 'NO_DISCLOSURE' })
    expect(turn.teacherRuns.runs).toMatchObject([{ phase: 'turn', outcome: 'ok' }])
  })

  it('cuts a label off the reply before it is ruled, stored and shown', async () => {
    const turn = setup('teacher [answer_question]: Print shows a value on the screen.')
    const events = await turn.send({ event: 'message', text: 'How does print work?' })
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: 'Print shows a value on the screen.' }])
    expect((await turn.stored()).map(message => message.text)).toEqual(['Print shows a value on the screen.'])
    expect(turn.teacherRuns.runs).toMatchObject([{ outcome: 'ok' }])
  })

  it('replaces a reply naming an internal move with the fallback, even with the move check off', async () => {
    const turn = setup('I chose answer_question for you.', { extra: { verifyShieldOn: false } })
    const events = await turn.send({ event: 'message', text: 'How does print work?' })
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: fallback }])
    expect((await turn.stored()).map(message => message.text)).toEqual([fallback])
    const decision = (await turn.decisions.list()).find(record => record.agent === 'teacher')!
    expect(decision).toMatchObject({ verdict: 'block', ruleId: 'internal_move_identifier', reasonCode: 'MOVE_IDENTIFIER_LEAKED' })
  })

  it('replaces a reply holding the reference solution with the fallback and keeps it nowhere', async () => {
    const turn = setup(leak)
    const events = await turn.send({ event: 'message', text: 'Just tell me the answer.' })
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: fallback }])
    expect((await turn.stored()).map(message => message.text)).toEqual([fallback])
    const decisions = await turn.decisions.list()
    const decision = decisions.find(record => record.agent === 'teacher' && record.proposedMove === 'answer_question')!
    expect(decision).toMatchObject({ verdict: 'block', ruledMove: null, ruleId: 'solution_disclosure', reasonCode: 'SOLUTION_DISCLOSED' })
    expect(decision.ruleChecks).toContainEqual({ ruleId: 'solution_disclosure', passed: false, reasonCode: 'SOLUTION_DISCLOSED' })
    expect(turn.teacherRuns.runs).toMatchObject([{ phase: 'turn', outcome: 'blocked', verdict: 'block' }])
    expect(JSON.stringify([events, decisions, turn.teacherRuns.runs])).not.toContain('+ name')
  })

  it('blocks a reply naming the correct option of the current Quiz question', async () => {
    const turn = setup('The right line is print("Hello").', { proposal: { type: 'explain_mistake', scope: moduleId } })
    const events = await turn.send({ event: 'quiz_answer', firstAnswer: true, moduleId, questionId: 'print-text', choice: 0 })
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: fallback }])
    expect((await turn.stored()).map(message => message.text)).not.toContain('The right line is print("Hello").')
  })

  // The open Quiz question is the one answered this turn, else the first one not yet solved.
  for (const [name, body] of [['module introduction', { event: 'open' }], ['student message', { event: 'message', text: 'Which line is it?' }]] as const) {
    it(`${name}: blocks a reply naming the correct option of the open Quiz question, with no answer this turn`, async () => {
      const turn = setup('The right line is print("Hello").', { proposal: { type: name === 'module introduction' ? 'explain_concept' : 'answer_question', scope: moduleId } })
      const events = await turn.send(body)
      expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: fallback }])
    })
  }

  it('moves the open Quiz question on once the first is solved', async () => {
    const turn = setup('A comment looks like # Note for a reader.')
    await turn.send({ event: 'quiz_answer', firstAnswer: true, moduleId, questionId: 'print-text', choice: 1 })
    const events = await turn.send({ event: 'message', text: 'Which line is a comment?' })
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: fallback }])
  })

  it('fails closed when the move gate throws', async () => {
    const gate: NonNullable<TurnOptions['responseGate']> = (pkg, context) => {
      if (pkg.move) throw new Error('gate broke')
      return ruleResponsePackage(pkg, context)
    }
    const turn = setup('Print shows a value on the screen.', { extra: { responseGate: gate } })
    const events = await turn.send({ event: 'message', text: 'How does print work?' })
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: fallback }])
    expect((await turn.stored()).map(message => message.text)).toEqual([fallback])
  })

  it('fails closed on the module introduction when the gate throws', async () => {
    const turn = setup('Print shows a value on the screen.', { proposal: { type: 'explain_concept', scope: moduleId }, extra: { responseGate: () => { throw new Error('gate broke') } } })
    const events = await turn.send({ event: 'open' })
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: fallback }])
  })

  it('still blocks a disclosing reply with the move check switched off', async () => {
    const turn = setup(leak, { extra: { verifyShieldOn: false } })
    const events = await turn.send({ event: 'message', text: 'Just tell me the answer.' })
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: fallback }])
  })

  it('fails closed with the fallback when the gate throws', async () => {
    const turn = setup('Print shows a value on the screen.', { extra: { responseGate: () => { throw new Error('gate broke') } } })
    const events = await turn.send({ event: 'message', text: 'How does print work?' })
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: fallback }])
    expect((await turn.stored()).map(message => message.text)).toEqual([fallback])
    expect(turn.teacherRuns.runs).toMatchObject([{ outcome: 'blocked' }])
  })

  it('refuses a reading suggestion for a passage not found in that turn together with its reply', async () => {
    const search = await corpus()
    // The server only ever picks a found passage, so the gate is handed none of them.
    const gate: NonNullable<TurnOptions['responseGate']> = (pkg, context) => ruleResponsePackage(pkg, { ...context, handed: [] })
    const turn = setup('Print shows a value.', { extra: { passageSearch: search, retrieval, responseGate: gate } })
    const events = await turn.send({ event: 'message', text: `/find ${question}` })
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: fallback }])
    expect((await turn.stored()).map(message => message.text)).toEqual([fallback])
    const decision = (await turn.decisions.list()).find(record => record.proposedMove === 'retrieve_passages')!
    expect(decision).toMatchObject({ verdict: 'block', reasonCode: 'PASSAGE_NOT_RETRIEVED' })
    expect(decision.ruleChecks).toContainEqual({ ruleId: 'reading_suggestion_retrieved', passed: false, reasonCode: 'PASSAGE_NOT_RETRIEVED' })
  })

  it('stores an approved reading card with a Find reply', async () => {
    const search = await corpus()
    const passage = (await search.search(defaultCourseId, 'print statement displays value screen', 1))[0]!
    const turn = setup('Print shows a value.', { reading: { passageId: passage.id }, extra: { passageSearch: search, retrieval } })
    await turn.send({ event: 'message', text: `/find ${question}` })
    const [reply] = await turn.stored()
    expect(reply).toMatchObject({ text: 'Print shows a value.', readingSuggestion: { passageId: passage.id, url: 'think-python', page: 4 } })
    const decision = (await turn.decisions.list()).find(record => record.proposedMove === 'retrieve_passages')!
    expect(decision.ruleChecks).toContainEqual({ ruleId: 'reading_suggestion_retrieved', passed: true, reasonCode: 'PASSAGE_RETRIEVED' })
  })

  it('releases the daily-limit notice without the gate', async () => {
    const turn = setup(leak, { extra: { dailyTurns: { take: async () => false } } })
    const events = await turn.send({ event: 'message', text: 'Hi' })
    expect(events).not.toContainEqual({ type: 'progress', stage: 'checking' })
  })
})

describe('a hint the Teacher could not word is given in the course\'s own words', () => {
  const ladder = pythonCourseSpec.modules[0]!.content!.hintLadder
  const hint: Move = { type: 'hint_level_N', level: 1, scope: moduleId }
  const ask = { event: 'message', text: 'Can I have a hint?' }
  const hintDecision = async (turn: ReturnType<typeof setup>) => (await turn.decisions.list()).find(record => record.proposedMove === 'hint_level_1')!

  it('sends the rung when the written hint discloses the solution, and records why', async () => {
    const turn = setup(leak, { proposal: hint })
    const events = await turn.send(ask)
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: ladder[0] }])
    expect(await turn.stored()).toMatchObject([{ text: ladder[0], approvedMove: 'hint_level_1' }])
    expect(await hintDecision(turn)).toMatchObject({ verdict: 'downgrade', ruledMove: 'hint_level_1', ruleId: 'solution_disclosure', reasonCode: 'SOLUTION_DISCLOSED' })
    expect(turn.teacherRuns.runs).toMatchObject([{ outcome: 'blocked', verdict: 'block' }])
  })

  it('sends the rung when the model fails to write', async () => {
    const turn = setup('', { agents: createFakeAgents({ proposal: hint, fail: 'render' }) })
    const events = await turn.send(ask)
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: ladder[0] }])
    expect(turn.teacherRuns.runs).toMatchObject([{ outcome: 'failed' }])
  })

  it('counts as the rung given, so the next hint is the next rung', async () => {
    const turn = setup(leak, { proposal: { ...hint, level: 3 } })
    await turn.send(ask)
    await turn.send(ask)
    expect((await turn.stored()).map(message => message.text)).toEqual([ladder[0], ladder[1]])
  })

  it('keeps the fallback when the course\'s own hint holds the solution', async () => {
    const spec = structuredClone(pythonCourseSpec)
    spec.modules[0]!.content!.hintLadder = [leak, ladder[1], ladder[2]]
    const turn = setup(leak, { proposal: hint, extra: { courses: createMemoryCourseStore([courseFromSpec(spec)]) } })
    const events = await turn.send(ask)
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: fallback }])
    expect(await hintDecision(turn)).toMatchObject({ verdict: 'block', ruledMove: null })
  })

  it('keeps the fallback when the gate throws', async () => {
    const gate: NonNullable<TurnOptions['responseGate']> = (pkg, context) => {
      if (pkg.reply !== null) throw new Error('gate broke')
      return ruleResponsePackage(pkg, context)
    }
    const turn = setup('Look at the quotes.', { proposal: hint, extra: { responseGate: gate } })
    const events = await turn.send(ask)
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: fallback }])
  })
})

describe('praise the server\'s checks do not support', () => {
  const praise = 'Your code is correct, well done!'
  const passed = { name: 'greeting for An', passed: true, expected: 'Hello, An', actual: 'Hello, An' }
  const ask = { event: 'message', text: 'Is my code right?' }
  const texts = async (turn: ReturnType<typeof setup>, body: unknown) =>
    (await turn.send(body)).flatMap(event => event.type === 'text' && event.author === 'teacher' ? [event.delta] : [])
  const withSubmission = (outcome: 'passed' | 'failed') => {
    const submissions = createMemorySubmissionStore()
    const results = [{ ...passed, passed: outcome === 'passed' }]
    return { submissions, record: () => submissions.record({ studentId: student, moduleId, exerciseId: 'say_hello', code: 'x', results, outcome, message: null }) }
  }

  it('is replaced before anything was submitted, and the log says why', async () => {
    const turn = setup(praise)
    expect(await texts(turn, ask)).toEqual([fallback])
    const decision = (await turn.decisions.list()).find(record => record.agent === 'teacher')!
    expect(decision).toMatchObject({ verdict: 'block', ruleId: 'correctness_claim', reasonCode: 'CLAIM_NOT_VERIFIED' })
  })

  it('is replaced after a stored failed submission and released after a stored passed one', async () => {
    for (const [outcome, expected] of [['failed', fallback], ['passed', praise]] as const) {
      const { submissions, record } = withSubmission(outcome)
      await record()
      expect(await texts(setup(praise, { extra: { submissions } }), ask), outcome).toEqual([expected])
    }
  })
})

const failedTest = { name: 'greeting for An', passed: false, expected: 'Hello, An', actual: 'An' }
const sandbox = () => createFakeSandbox({ outcome: 'checked', results: [failedTest] })

// Every path that renders the Teacher's words.
const generatedPaths: { name: string, proposal: Move, body: unknown, extra?: () => Partial<TurnOptions> }[] = [
  { name: 'module introduction', proposal: { type: 'explain_concept', scope: moduleId }, body: { event: 'open' } },
  { name: 'student message', proposal: { type: 'answer_question', scope: moduleId }, body: { event: 'message', text: 'How does print work?' } },
  { name: 'after a failed Submission', proposal: { type: 'explain_mistake', scope: moduleId }, body: { event: 'submission', code: 'def hello(name):\n    return name', results: [failedTest] }, extra: () => ({ sandbox: sandbox() }) },
  { name: 'after a wrong Quiz answer', proposal: { type: 'explain_mistake', scope: moduleId }, body: { event: 'quiz_answer', firstAnswer: true, moduleId, questionId: 'print-text', choice: 0 } },
]

describe('every generated Teacher reply goes through the gate', () => {
  for (const path of generatedPaths) {
    it(`${path.name}: the approved reply is released whole after the checking stage`, async () => {
      const turn = setup('Print shows a value on the screen.', { proposal: path.proposal, extra: path.extra?.() })
      const events = await turn.send(path.body)
      const texts = events.filter(event => event.type === 'text')
      expect(texts).toEqual([{ type: 'text', author: 'teacher', delta: 'Print shows a value on the screen.' }])
      const checking = events.findIndex(event => event.type === 'progress' && event.stage === 'checking')
      expect(checking).toBeGreaterThanOrEqual(0)
      expect(checking).toBeLessThan(events.indexOf(texts[0]!))
    })

    it(`${path.name}: a reply disclosing the solution is replaced by the fallback`, async () => {
      const turn = setup(leak, { proposal: path.proposal, extra: path.extra?.() })
      const events = await turn.send(path.body)
      expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: fallback }])
      expect((await turn.stored()).map(message => message.text)).toEqual([fallback])
      expect(JSON.stringify(events)).not.toContain('+ name')
    })
  }

  // The guard: generated text must never reach the student before the gate has ruled it.
  it('no path yields generated Teacher text before the gate has ruled it', async () => {
    for (const path of generatedPaths) {
      const ruled: string[] = []
      const order: string[] = []
      const gate: NonNullable<TurnOptions['responseGate']> = (pkg, context) => {
        // The move is ruled alone first; only a ruling of words counts here.
        if (pkg.reply !== null) {
          ruled.push(pkg.reply)
          order.push('ruled')
        }
        return ruleResponsePackage(pkg, context)
      }
      const turn = setup('Print shows a value. And it ends the line.', { proposal: path.proposal, extra: { responseGate: gate, ...path.extra?.() } })
      for (const event of await turn.send(path.body)) {
        if (event.type === 'text') order.push(ruled.includes(event.delta) ? 'released' : `unruled:${event.delta}`)
      }
      expect(order, path.name).toEqual(['ruled', 'released'])
    }
  })

  it('a redirect is fixed text, released without the gate', async () => {
    const gate = vi.fn(ruleResponsePackage)
    const turn = setup('unused', { proposal: { type: 'explain_concept', scope: 'out_of_course' }, extra: { responseGate: gate } })
    const events = await turn.send({ event: 'message', text: 'hey how are you' })
    const texts = events.filter(event => event.type === 'text')
    expect(texts).toHaveLength(1)
    expect(texts[0]).not.toEqual({ type: 'text', author: 'teacher', delta: fallback })
    expect(gate.mock.calls.filter(([pkg]) => pkg.reply !== null)).toEqual([])
  })

  it('the could-not-answer message is released without the gate', async () => {
    const gate = vi.fn(ruleResponsePackage)
    const turn = setup('', { extra: { responseGate: gate } })
    await turn.send({ event: 'message', text: 'How does print work?' })
    expect((await turn.stored()).map(message => message.text)).toEqual([fallback])
    expect(gate.mock.calls.filter(([pkg]) => pkg.reply !== null)).toEqual([])
  })
})
