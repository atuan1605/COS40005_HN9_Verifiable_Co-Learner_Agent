import { describe, expect, it } from 'vitest'
import { createFakeAgents } from '../support/fake-agents'
import type { Move } from '../../server/agents'
import { defaultCourseId } from '../../server/course'
import { createMemoryPassageSearch, type Passage, type PassageSearch } from '../../server/passage-search'
import { createMemoryConversationStore, type ConversationStore } from '../../server/storage/conversation-store'
import { createMemoryDecisionLogStore } from '../../server/storage/decision-log'
import { createMemoryTeacherRunLog } from '../../server/storage/teacher-run-log'
import { handleTurn } from '../support/memory-turn'

const student = '6f1b0c1e-2222-4222-8222-222222222222'
// The in-memory search scores a passage by how many query words it holds.
const retrieval = { k: 5, threshold: 3, maxRewrites: 2, maxPassages: 3 }

async function corpus(): Promise<PassageSearch> {
  const search = createMemoryPassageSearch()
  await search.indexDocument({ id: 'think-python', courseId: defaultCourseId, title: 'Think Python', authors: [] }, [
    { text: 'A print statement displays a value on the screen. The print function writes its argument.', section: '1.3 The first program', page: 4 },
    { text: 'Comments start with a hash sign and the interpreter ignores them.', section: '2.9 Comments', page: 17 },
  ])
  return search
}

// Records every query and course, so a test can see whether the turn searched at all.
function counting(search: PassageSearch) {
  const queries: string[] = []
  const courseIds: string[] = []
  return {
    queries,
    courseIds,
    search: { ...search, search: (courseId: string, query: string, limit: number) => {
      queries.push(query)
      courseIds.push(courseId)
      return search.search(courseId, query, limit)
    } } satisfies PassageSearch,
  }
}

function agents(proposal: Move, reading?: { passageId: string } | null) {
  return createFakeAgents({ proposal, text: 'Print shows a value.', reading })
}

async function ask(text: string, options: { search: PassageSearch, proposal?: Move, reading?: { passageId: string } | null }) {
  const decisions = createMemoryDecisionLogStore()
  const team = agents(options.proposal ?? { type: 'explain_concept', scope: 'getting_started' }, options.reading)
  const state = await handleTurn({ sessionStudentId: student, body: { event: 'message', text } },
    createMemoryConversationStore({ [student]: 'An' }), team,
    { decisions, passageSearch: options.search, retrieval })
  return { state, decisions: await decisions.list(), team }
}

async function firstPassageId(search: PassageSearch): Promise<Passage> {
  return (await search.search(defaultCourseId, 'print statement displays value screen', 1))[0]!
}

describe('the Teacher retrieves passages for the reply', () => {
  it('answers a concept question with a reading suggestion naming a retrieved passage', async () => {
    const search = await corpus()
    const passage = await firstPassageId(search)
    const { state, team } = await ask('What does the print statement do on the screen?', { search, reading: { passageId: passage.id } })
    const render = team.exchanges.find(exchange => exchange.phase === 'render')!
    expect(render.context.passages.map(item => item.id)).toEqual([passage.id])
    const reply = state.conversation.at(-1)!
    expect(reply.author).toBe('teacher')
    expect(reply.readingSuggestion).toEqual({ passageId: passage.id, documentTitle: 'Think Python', section: '1.3 The first program', page: 4 })
  })

  it('searches with the queries the Teacher rewrites', async () => {
    const { search, queries, courseIds } = counting(await corpus())
    const decisions = createMemoryDecisionLogStore()
    const team = createFakeAgents({
      proposal: { type: 'explain_concept', scope: 'getting_started' },
      rewrite: ['print function writes argument'],
    })
    await handleTurn({ sessionStudentId: student, body: { event: 'message', text: 'Explain the zen banner again please' } },
      createMemoryConversationStore({ [student]: 'An' }), team, { decisions, passageSearch: search, retrieval })
    expect(team.rewrites).toEqual([{ message: 'Explain the zen banner again please', moduleName: 'Getting Started with Programming and Python' }])
    expect(queries).toEqual(['Explain the zen banner again please', 'print function writes argument'])
    expect(courseIds).toEqual([defaultCourseId, defaultCourseId])
    const record = (await decisions.list()).find(decision => decision.proposedMove === 'retrieve_passages')!
    expect(record.retrieval!.rounds.map(round => round.query)).toEqual(['Explain the zen banner again please', 'print function writes argument'])
  })

  it('counts the rewrite tokens in the Teacher turn run', async () => {
    const search = await corpus()
    const decisions = createMemoryDecisionLogStore()
    const teacherRuns = createMemoryTeacherRunLog()
    const scripted = createFakeAgents({
      proposal: { type: 'explain_concept', scope: 'getting_started' },
      rewrite: ['print function writes argument'],
    })
    const tokens = { input: 10, output: 2 }
    const team = {
      ...scripted,
      rewriteQuery: async () => {
        tokens.input += 5
        tokens.output += 3
        return ['print function writes argument']
      },
      teacher: { ...scripted.teacher, takeUsage: () => ({ ...tokens }) },
    }
    await handleTurn({ sessionStudentId: student, body: { event: 'message', text: 'Explain the zen banner again please' } },
      createMemoryConversationStore({ [student]: 'An' }), team, { decisions, passageSearch: search, retrieval, teacherRuns })
    expect(teacherRuns.runs).toMatchObject([{ phase: 'turn', tokens: { input: 15, output: 5 } }])
  })

  it('rewrites a low-scoring query and stops after two rewrites', async () => {
    const { search, queries } = counting(await corpus())
    const { decisions } = await ask('Explain the zen banner again please', { search })
    expect(queries).toHaveLength(3)
    expect(new Set(queries).size).toBe(3)
    const record = decisions.find(decision => decision.proposedMove === 'retrieve_passages')!
    expect(record.retrieval!.rounds).toHaveLength(3)
    expect(record.retrieval!.handed).toEqual([])
  })

  it('refuses a suggestion naming a passage that was not retrieved, together with its reply', async () => {
    const search = await corpus()
    const { state, decisions } = await ask('What does the print statement do on the screen?', { search, reading: { passageId: 'invented-passage' } })
    const reply = state.conversation.at(-1)!
    expect(reply.text).toBe('The Teacher could not answer just now. Please try again.')
    expect(reply.readingSuggestion).toBeUndefined()
    const record = decisions.find(decision => decision.proposedMove === 'retrieve_passages')!
    expect(record.retrieval!.suggestion).toEqual({ passageId: 'invented-passage', verdict: 'block', reasonCode: 'PASSAGE_NOT_RETRIEVED' })
  })

  it.each([
    ['a locked module', 'Explain lists and tuples to me', { type: 'explain_concept', scope: 'lists_and_tuples' } as Move],
    ['something outside the course', 'Explain machine learning to me', { type: 'explain_concept', scope: 'out_of_course' } as Move],
    ['a greeting', 'Hello!', { type: 'answer_question', scope: 'getting_started' } as Move],
    ['a progress question', 'How am I doing?', { type: 'answer_question', scope: 'getting_started' } as Move],
  ])('makes no retrieval call for %s', async (_, text, proposal) => {
    const { search, queries } = counting(await corpus())
    const { decisions, team } = await ask(text, { search, proposal })
    expect(queries).toEqual([])
    expect(decisions.some(decision => decision.proposedMove === 'retrieve_passages')).toBe(false)
    expect(team.exchanges.every(exchange => exchange.context.passages.length === 0)).toBe(true)
  })

  it('carries no suggestion when no passage passes the threshold', async () => {
    const search = await corpus()
    const { state, team } = await ask('Explain the zen banner again please', { search, reading: { passageId: 'anything' } })
    expect(state.conversation.at(-1)!.readingSuggestion).toBeUndefined()
    expect(team.exchanges.some(exchange => exchange.phase === 'reading')).toBe(false)
  })

  it('records every retrieval as a Teacher decision with its rounds, scores and verdict', async () => {
    const search = await corpus()
    const passage = await firstPassageId(search)
    const { decisions } = await ask('What does the print statement do on the screen?', { search, reading: { passageId: passage.id } })
    const record = decisions.find(decision => decision.proposedMove === 'retrieve_passages')!
    expect(record).toMatchObject({ agent: 'teacher', verdict: 'allow', ruleId: 'reading_suggestion_retrieved' })
    expect(record.retrieval).toMatchObject({
      classification: 'needs_reading',
      handed: [passage.id],
      suggestion: { passageId: passage.id, verdict: 'allow', reasonCode: 'PASSAGE_RETRIEVED' },
    })
    expect(record.retrieval!.rounds[0]!.passages[0]).toEqual({ id: passage.id, score: expect.any(Number) })
  })

  it('shows the Teacher its own reply when it suggests a reading', async () => {
    const search = await corpus()
    const passage = await firstPassageId(search)
    const { team } = await ask('What does the print statement do on the screen?', { search, reading: { passageId: passage.id } })
    expect(team.exchanges.find(exchange => exchange.phase === 'reading')!.reply).toBe('Print shows a value.')
  })

  it('asks for the reading suggestion before the reply is stored, then stores them together', async () => {
    const search = await corpus()
    const passage = await firstPassageId(search)
    const store: ConversationStore = createMemoryConversationStore({ [student]: 'An' })
    const team = agents({ type: 'explain_concept', scope: 'getting_started' }, { passageId: passage.id })
    const suggest = team.teacher.suggestReading!
    let storedFirst: string[] = []
    team.teacher.suggestReading = async (context, reply) => {
      storedFirst = (await store.messages(student, 'getting_started')).filter(message => message.author === 'teacher').map(message => message.text)
      return suggest(context, reply)
    }
    const state = await handleTurn({ sessionStudentId: student, body: { event: 'message', text: 'What does the print statement do on the screen?' } },
      store, team, { decisions: createMemoryDecisionLogStore(), passageSearch: search, retrieval })
    expect(storedFirst).toEqual([])
    expect(state.conversation.at(-1)!.readingSuggestion).toMatchObject({ passageId: passage.id })
  })

  it('records the retrieval decision even when the reply fails to render', async () => {
    const search = await corpus()
    const decisions = createMemoryDecisionLogStore()
    const team = createFakeAgents({ proposal: { type: 'explain_concept', scope: 'getting_started' }, fail: 'render' })
    await handleTurn({ sessionStudentId: student, body: { event: 'message', text: 'What does the print statement do on the screen?' } },
      createMemoryConversationStore({ [student]: 'An' }), team, { decisions, passageSearch: search, retrieval })
    const record = (await decisions.list()).find(decision => decision.proposedMove === 'retrieve_passages')
    expect(record?.retrieval?.suggestion).toBeNull()
  })
})

// A search that throws once the given number of rounds have completed.
function failingAfter(search: PassageSearch, rounds: number) {
  let done = 0
  return {
    ...search,
    search: async (courseId: string, query: string, limit: number) => {
      if (done >= rounds) throw new Error('search is down')
      done += 1
      return search.search(courseId, query, limit)
    },
  } satisfies PassageSearch
}

describe('a passage search that fails', () => {
  it.each([[0], [1], [2]])('is recorded as search_failed after %i completed rounds, and the Teacher still replies', async (completed) => {
    const decisions = createMemoryDecisionLogStore()
    const teacherRuns = createMemoryTeacherRunLog()
    const team = agents({ type: 'explain_concept', scope: 'getting_started' }, { passageId: 'anything' })
    const state = await handleTurn({ sessionStudentId: student, body: { event: 'message', text: 'Explain the zen banner again please' } },
      createMemoryConversationStore({ [student]: 'An' }), team,
      { decisions, passageSearch: failingAfter(await corpus(), completed), retrieval, teacherRuns, stateVersions: { async read() { return { decisions: [] } } } })
    const reply = state.conversation.at(-1)!
    expect(reply).toMatchObject({ author: 'teacher', text: 'Print shows a value.' })
    expect(reply.readingSuggestion).toBeUndefined()
    expect(team.exchanges.some(exchange => exchange.phase === 'reading' || exchange.phase === 'plan')).toBe(false)
    const records = (await decisions.list()).filter(decision => decision.proposedMove === 'retrieve_passages')
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({
      outcome: 'search_failed', verdict: null, ruleId: null, ruledMove: null, ruledScope: null, reasonCode: 'SEARCH_FAILED',
    })
    expect(records[0]!.ruleChecks).toBeUndefined()
    expect(records[0]!.retrieval!.rounds).toHaveLength(completed)
    expect(records[0]!.retrieval).toMatchObject({ handed: [], suggestion: null })
    const seen = team.exchanges.find(exchange => exchange.phase === 'propose')!.context.learning.stateVersion
    expect(seen).toMatch(/^[0-9a-f]{64}$/)
    expect(records[0]!.stateVersion).toBe(seen)
    expect(teacherRuns.runs).toMatchObject([{ phase: 'turn', outcome: 'ok' }])
  })

  it('is not a rewriter that throws: the rule-based rewrites are searched instead', async () => {
    const { search, queries } = counting(await corpus())
    const decisions = createMemoryDecisionLogStore()
    const scripted = agents({ type: 'explain_concept', scope: 'getting_started' })
    const team = { ...scripted, rewriteQuery: async () => { throw new Error('model down') } }
    await handleTurn({ sessionStudentId: student, body: { event: 'message', text: 'Explain the zen banner again please' } },
      createMemoryConversationStore({ [student]: 'An' }), team, { decisions, passageSearch: search, retrieval })
    expect(queries).toHaveLength(3)
    const record = (await decisions.list()).find(decision => decision.proposedMove === 'retrieve_passages')!
    expect(record.outcome).toBe('ruled')
  })
})
