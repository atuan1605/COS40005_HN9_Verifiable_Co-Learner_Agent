import { describe, expect, it } from 'vitest'
import { createFakeAgents } from './fake-agents'
import type { Agents, Move } from '../server/agents'
import { courseFromSpec, defaultCourseId, pythonCourseSpec } from '../server/course'
import { createMemoryPassageSearch, type PassageSearch } from '../server/passage-search'
import { createMemoryConversationStore, type ConversationStore } from '../server/storage/conversation-store'
import { createMemoryCourseStore } from '../server/storage/course-store'
import { createMemoryDecisionLogStore } from '../server/storage/decision-log'
import { createMemoryQuizAnswerStore } from '../server/storage/quiz-answer-store'
import { createMemoryTeacherRunLog } from '../server/storage/teacher-run-log'
import { streamTurn, type TurnOptions } from '../server/turn/handle-turn'

const student = '6f1b0c1e-5555-4555-8555-555555555555'
const moduleId = 'getting_started'
const fallback = 'The Teacher could not answer just now. Please try again.'
// A line of say_hello's reference solution.
const leak = 'Write it as: return "Hello, " + name'
const question = 'What does the print statement do on the screen?'
const retrieval = { k: 5, threshold: 3, maxRewrites: 2, maxPassages: 3 }

async function corpus(): Promise<PassageSearch> {
  const search = createMemoryPassageSearch()
  await search.indexDocument({ id: 'think-python', courseId: defaultCourseId, title: 'Think Python', authors: [] }, [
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

  it('refuses a reading suggestion for a passage not handed on together with its reply', async () => {
    const search = await corpus()
    const turn = setup('Print shows a value.', { proposal: { type: 'explain_concept', scope: moduleId }, reading: { passageId: 'invented' }, extra: { passageSearch: search, retrieval } })
    const events = await turn.send({ event: 'message', text: question })
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: fallback }])
    expect((await turn.stored()).map(message => message.text)).toEqual([fallback])
    const decision = (await turn.decisions.list()).find(record => record.proposedMove === 'explain_concept')!
    expect(decision.ruleChecks).toContainEqual({ ruleId: 'reading_suggestion_retrieved', passed: false, reasonCode: 'PASSAGE_NOT_RETRIEVED' })
  })

  it('stores an approved reading card with its reply', async () => {
    const search = await corpus()
    const passage = (await search.search(defaultCourseId, 'print statement displays value screen', 1))[0]!
    const turn = setup('Print shows a value.', { proposal: { type: 'explain_concept', scope: moduleId }, reading: { passageId: passage.id }, extra: { passageSearch: search, retrieval } })
    await turn.send({ event: 'message', text: question })
    const [reply] = await turn.stored()
    expect(reply).toMatchObject({ text: 'Print shows a value.', readingSuggestion: { passageId: passage.id, page: 4 } })
    const decision = (await turn.decisions.list()).find(record => record.proposedMove === 'explain_concept')!
    expect(decision.ruleChecks).toContainEqual({ ruleId: 'reading_suggestion_retrieved', passed: true, reasonCode: 'PASSAGE_RETRIEVED' })
  })

  it('releases the daily-limit notice without the gate', async () => {
    const turn = setup(leak, { extra: { dailyTurns: { take: async () => false } } })
    const events = await turn.send({ event: 'message', text: 'Hi' })
    expect(events).not.toContainEqual({ type: 'progress', stage: 'checking' })
  })
})
