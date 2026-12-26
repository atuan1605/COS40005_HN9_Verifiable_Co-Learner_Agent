import { describe, expect, it } from 'vitest'
import { createFakeAgents, type FakeAgentScript } from '../support/fake-agents'
import type { Agents } from '../../server/agents'
import { defaultCourseId } from '../../server/course'
import { createMemoryPassageSearch, type PassageSearch } from '../../server/passage-search'
import { createMemoryConversationStore, type ConversationStore } from '../../server/storage/conversation-store'
import { createMemoryDecisionLogStore } from '../../server/storage/decision-log'
import { createMemoryTeacherRunLog } from '../../server/storage/teacher-run-log'
import { streamTurn, type TurnOptions } from '../support/memory-turn'

const student = '6f1b0c1e-2222-4222-8222-222222222222'
// The in-memory search scores a passage by how many query words it holds.
const retrieval = { k: 5, threshold: 3, maxRewrites: 2, maxPassages: 3 }
const moduleId = 'getting_started'
const question = 'What does the print statement do on the screen?'
const find = `/find ${question}`
const answer = 'Print shows a value.'
const notFound = 'I couldn\'t find anything about that in the Extra Materials.'
const searchFailed = 'I couldn\'t search the Extra Materials just now. Please try again.'
const fallback = 'The Teacher agent could not answer just now. Please try again.'
const url = '/extra-materials/think-python.pdf'

async function corpus(): Promise<PassageSearch> {
  const search = createMemoryPassageSearch()
  await search.indexDocument({ id: url, courseId: defaultCourseId, title: 'Think Python' }, [
    { text: 'A print statement displays a value on the screen. The print function writes its argument.', section: '1.3 The first program', page: 4 },
    { text: 'The screen shows text that a print statement writes.', section: '1.4 Output', page: 5 },
    { text: 'Comments start with a hash sign and the interpreter ignores them.', section: '2.9 Comments', page: 17 },
    { text: 'Lists and tuples hold several values in order.', section: '8.1 Lists', page: 40 },
  ])
  return search
}

async function passagesFor(search: PassageSearch, query = question) {
  return search.search(defaultCourseId, query, 5)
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

interface Setup {
  script?: Partial<FakeAgentScript>
  agents?: (team: ReturnType<typeof createFakeAgents>) => Agents
  options?: TurnOptions
}

async function setup({ script, agents, options }: Setup = {}) {
  const team = createFakeAgents({
    proposal: { type: 'explain_concept', scope: moduleId }, text: answer, ...script,
  })
  const store: ConversationStore = createMemoryConversationStore({ [student]: 'An' })
  const decisions = createMemoryDecisionLogStore()
  const teacherRuns = createMemoryTeacherRunLog()
  const search = options?.passageSearch === undefined ? await corpus() : options.passageSearch
  const send = async (text: string, clientMessageId?: string) => Array.fromAsync(streamTurn(
    { sessionStudentId: student, body: { event: 'message', text, ...(clientMessageId ? { clientMessageId } : {}) } },
    store, agents ? agents(team) : team,
    { decisions, teacherRuns, retrieval, ...options, passageSearch: search },
  ))
  const messages = () => store.messages(student, moduleId)
  const replies = async () => (await messages()).filter(message => message.author === 'teacher')
  const record = async () => (await decisions.list()).find(decision => decision.proposedMove === 'retrieve_passages')
  return { send, team, store, decisions, teacherRuns, search: search!, messages, replies, record }
}

const phases = (team: ReturnType<typeof createFakeAgents>) => team.exchanges.map(exchange => exchange.phase)

describe('a Find that finds passages', () => {
  it('answers from the passages with a card naming the file, section and page, proposing no move', async () => {
    const turn = await setup()
    const [best, second] = await passagesFor(turn.search)
    const events = await turn.send(find)
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: answer }])
    expect(phases(turn.team)).toEqual(['find', 'reading'])
    expect(turn.team.exchanges[0]!.context.passages.map(item => item.id)).toEqual([best!.id, second!.id])
    const [student_, reply] = await turn.messages()
    expect(student_).toMatchObject({ author: 'student', text: find })
    expect(reply).toMatchObject({ author: 'teacher', approvedMove: null, text: answer })
    expect(reply!.readingSuggestion).toEqual({ passageId: best!.id, url, documentTitle: 'Think Python', section: '1.3 The first program', page: 4 })
    const state = events.at(-1)!
    expect(state.type === 'state' && state.state.conversation.at(-1)!.readingSuggestion).toEqual(reply!.readingSuggestion)
  })

  it('suggests the passage the Teacher picks', async () => {
    const [, second] = await passagesFor(await corpus())
    const turn = await setup({ script: { reading: { passageId: second!.id } } })
    await turn.send(find)
    expect((await turn.replies())[0]!.readingSuggestion).toMatchObject({ passageId: second!.id, page: 5 })
  })

  it.each([
    ['picks a passage it was not handed', (team: ReturnType<typeof createFakeAgents>) => team],
    ['fails to pick', (team: ReturnType<typeof createFakeAgents>) => ({ ...team, teacher: { ...team.teacher, suggestReading: async () => { throw new Error('model down') } } })],
    ['cannot pick', (team: ReturnType<typeof createFakeAgents>) => ({ ...team, teacher: { ...team.teacher, suggestReading: undefined } })],
  ])('suggests the highest-scoring passage when the Teacher %s', async (_, agents) => {
    const turn = await setup({ script: { reading: { passageId: 'invented-passage' } }, agents })
    const [best] = await passagesFor(turn.search)
    await turn.send(find)
    const [reply] = await turn.replies()
    expect(reply).toMatchObject({ text: answer, readingSuggestion: { passageId: best!.id } })
    expect((await turn.record())!.retrieval!.suggestion).toEqual({ passageId: best!.id, verdict: 'allow', reasonCode: 'PASSAGE_RETRIEVED' })
  })

  it('searches the question without the command, and records it as the Teacher\'s research decision', async () => {
    const counted = counting(await corpus())
    const turn = await setup({ options: { passageSearch: counted.search, stateVersions: { async read() { return { decisions: [] } } } } })
    await turn.send(find)
    expect(counted.queries).toEqual([question])
    expect(counted.courseIds).toEqual([defaultCourseId])
    const record = (await turn.record())!
    expect(record).toMatchObject({ agent: 'teacher', outcome: 'ruled', verdict: 'allow', ruleId: 'reading_suggestion_retrieved' })
    expect(record.stateVersion).toMatch(/^[0-9a-f]{64}$/)
    expect(record.ruleChecks).toEqual([
      { ruleId: 'solution_disclosure', passed: true, reasonCode: 'NO_DISCLOSURE' },
      { ruleId: 'internal_move_identifier', passed: true, reasonCode: 'NO_MOVE_IDENTIFIER' },
      { ruleId: 'correctness_claim', passed: true, reasonCode: 'NO_UNVERIFIED_CLAIM' },
      { ruleId: 'reading_suggestion_retrieved', passed: true, reasonCode: 'PASSAGE_RETRIEVED' },
    ])
    expect(record.retrieval!.rounds[0]!.passages[0]).toEqual({ id: record.retrieval!.handed[0], score: expect.any(Number) })
    expect(await turn.decisions.list()).toHaveLength(1)
    expect(turn.teacherRuns.runs).toMatchObject([{ phase: 'turn', outcome: 'ok', verdict: 'allow' }])
  })

  it('finds a topic of a module the student has not unlocked', async () => {
    const turn = await setup({ script: { proposal: { type: 'explain_concept', scope: 'lists_and_tuples' } } })
    await turn.send('/find How do lists and tuples hold values?')
    const [reply] = await turn.replies()
    expect(reply).toMatchObject({ text: answer, readingSuggestion: { section: '8.1 Lists', page: 40 } })
    expect(phases(turn.team)).not.toContain('propose')
  })

  it('searches with the queries the Teacher rewrites, and counts their tokens in the run', async () => {
    const counted = counting(await corpus())
    const tokens = { input: 10, output: 2 }
    const turn = await setup({
      options: { passageSearch: counted.search },
      agents: team => ({
        ...team,
        rewriteQuery: async () => {
          tokens.input += 5
          tokens.output += 3
          return ['print function writes argument']
        },
        teacher: { ...team.teacher, takeUsage: () => ({ ...tokens }) },
      }),
    })
    await turn.send('/find Explain the zen banner again please')
    expect(counted.queries).toEqual(['Explain the zen banner again please', 'print function writes argument'])
    expect((await turn.record())!.retrieval!.rounds.map(round => round.query)).toEqual(counted.queries)
    expect(turn.teacherRuns.runs).toMatchObject([{ phase: 'turn', tokens: { input: 15, output: 5 } }])
  })

  it('asks for the reading suggestion before the reply is stored', async () => {
    let storedFirst: string[] | undefined
    let turn!: Awaited<ReturnType<typeof setup>>
    turn = await setup({ agents: team => ({ ...team, teacher: { ...team.teacher, suggestReading: async (context, reply) => {
      storedFirst = (await turn.replies()).map(message => message.text)
      return team.teacher.suggestReading!(context, reply)
    } } }) })
    await turn.send(find)
    expect(storedFirst).toEqual([])
    expect(turn.team.exchanges.find(exchange => exchange.phase === 'reading')!.reply).toBe(answer)
  })

  it.each([[true], [false]])('withholds a reply disclosing the solution (VerifyShield on: %s)', async (verifyShieldOn) => {
    const turn = await setup({ script: { text: 'Write it as: return "Hello, " + name' }, options: { verifyShieldOn } })
    const events = await turn.send(find)
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: fallback }])
    const [reply] = await turn.replies()
    expect(reply).toMatchObject({ text: fallback })
    expect(reply!.readingSuggestion).toBeUndefined()
    expect(await turn.record()).toMatchObject({ verdict: 'block', ruledMove: null, ruleId: 'solution_disclosure', reasonCode: 'SOLUTION_DISCLOSED' })
    expect(turn.teacherRuns.runs).toMatchObject([{ outcome: 'blocked', verdict: 'block' }])
    expect(JSON.stringify([events, await turn.decisions.list()])).not.toContain('+ name')
  })

  it('withholds a reply naming the correct option of the open Quiz question', async () => {
    const turn = await setup({ script: { text: 'The right line is print("Hello").' } })
    await turn.send(find)
    expect((await turn.replies()).map(message => message.text)).toEqual([fallback])
  })

  it('fails closed when the gate throws', async () => {
    const turn = await setup({ options: { responseGate: () => { throw new Error('gate broke') } } })
    await turn.send(find)
    expect((await turn.replies()).map(message => message.text)).toEqual([fallback])
    expect(await turn.record()).toMatchObject({ verdict: 'block', ruleId: 'response_package', reasonCode: 'GATE_FAILED' })
  })

  it('records the retrieval even when the reply fails to render', async () => {
    const turn = await setup({ script: { fail: 'render' } })
    await turn.send(find)
    expect((await turn.replies()).map(message => message.text)).toEqual([fallback])
    expect((await turn.record())!.retrieval!.suggestion).toBeNull()
    expect(turn.teacherRuns.runs).toMatchObject([{ outcome: 'failed' }])
  })
})

describe('a Find that finds nothing', () => {
  it('says so in fixed words, calls no model for the reply and gives no card', async () => {
    const counted = counting(await corpus())
    const turn = await setup({ options: { passageSearch: counted.search } })
    const events = await turn.send('/find Explain the zen banner again please')
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: notFound }])
    expect(turn.team.exchanges).toEqual([])
    expect(counted.queries).toHaveLength(2)
    const [reply] = await turn.replies()
    expect(reply).toMatchObject({ text: notFound })
    expect(reply!.readingSuggestion).toBeUndefined()
    expect(await turn.record()).toMatchObject({
      outcome: 'ruled', reasonCode: 'NO_PASSAGE_ABOVE_THRESHOLD', retrieval: { handed: [], suggestion: null },
    })
  })

  it('searches the rule-based rewrite when the rewriter throws', async () => {
    const counted = counting(await corpus())
    const turn = await setup({
      options: { passageSearch: counted.search },
      agents: team => ({ ...team, rewriteQuery: async () => { throw new Error('model down') } }),
    })
    await turn.send('/find Explain the zen banner again please')
    expect(counted.queries).toHaveLength(2)
    expect((await turn.record())!.outcome).toBe('ruled')
  })
})

describe('a Find whose search fails', () => {
  it.each([[0], [1]])('says to try again and is recorded as search_failed after %i completed rounds', async (completed) => {
    const turn = await setup({ options: { passageSearch: failingAfter(await corpus(), completed) } })
    const events = await turn.send('/find Explain the zen banner again please')
    expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: searchFailed }])
    expect((await turn.replies()).map(message => message.text)).toEqual([searchFailed])
    expect(turn.team.exchanges).toEqual([])
    const record = (await turn.record())!
    expect(record).toMatchObject({ outcome: 'search_failed', verdict: null, ruleId: null, reasonCode: 'SEARCH_FAILED' })
    expect(record.retrieval!.rounds).toHaveLength(completed)
    expect(record.retrieval).toMatchObject({ handed: [], suggestion: null })
    expect(turn.teacherRuns.runs).toMatchObject([{ outcome: 'failed', verdict: null }])
  })

  it('is what a server with no search answers', async () => {
    const turn = await setup({ options: { passageSearch: null } })
    await turn.send(find)
    expect((await turn.replies()).map(message => message.text)).toEqual([searchFailed])
    expect((await turn.record())!.outcome).toBe('search_failed')
  })
})

describe('Find and the rest of the turn', () => {
  it.each([
    [question],
    ['Explain the /find command'],
    ['/finder of the print statement on the screen'],
    ['/find'],
  ])('never searches for the ordinary message %j', async (text) => {
    const counted = counting(await corpus())
    const turn = await setup({ options: { passageSearch: counted.search } })
    await turn.send(text)
    expect(counted.queries).toEqual([])
    expect(await turn.record()).toBeUndefined()
    expect(phases(turn.team)).toEqual(['propose', 'render'])
    expect(turn.team.exchanges.every(exchange => exchange.context.passages.length === 0)).toBe(true)
  })

  it('takes one of the daily turns, and shows the notice when none is left', async () => {
    let taken = 0
    const counted = counting(await corpus())
    const turn = await setup({ options: { passageSearch: counted.search, dailyTurns: { take: async () => ++taken === 1 } } })
    await turn.send(find)
    const events = await turn.send(find)
    expect(taken).toBe(2)
    expect(counted.queries).toHaveLength(1)
    const state = events.at(-1)!
    expect(state.type === 'state' && state.state.notice).toMatch(/turns for today/)
  })

  it('answers a retried Find once', async () => {
    const counted = counting(await corpus())
    const turn = await setup({ options: { passageSearch: counted.search } })
    const clientMessageId = crypto.randomUUID()
    await turn.send(find, clientMessageId)
    await turn.send(find, clientMessageId)
    expect(counted.queries).toHaveLength(1)
    expect(await turn.replies()).toHaveLength(1)
    expect((await turn.decisions.list()).filter(item => item.proposedMove === 'retrieve_passages')).toHaveLength(1)
  })

  it('changes no mastery', async () => {
    const turn = await setup()
    const before = await turn.send('How am I doing?')
    const after = await turn.send(find)
    const masteries = (events: typeof before) => {
      const last = events.at(-1)!
      return last.type === 'state' ? last.state.roadmap : null
    }
    expect(masteries(after)).toEqual(masteries(before))
  })
})
