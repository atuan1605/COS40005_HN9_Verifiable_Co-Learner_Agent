import { expect, it, vi } from 'vitest'
import { createFakeAgents } from '../support/fake-agents'
import { type ResearchAssessmentInput, type ResearchAssessor, type Move } from '../../server/agents'
import { defaultCourseId } from '../../server/course'
import { createMemoryPassageSearch } from '../../server/passage-search'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryDecisionLogStore } from '../../server/storage/decision-log'
import { streamTurn, type TurnOptions } from '../support/memory-turn'

const student = '00000000-0000-4000-8000-000000000003'
const moduleId = 'getting_started'
const config = { k: 5, threshold: 0.1, maxRewrites: 2, maxPassages: 3 }

// Extra Materials are open to the whole course, including files about modules not yet unlocked.
async function corpus() {
  const search = createMemoryPassageSearch()
  const document = { courseId: defaultCourseId, title: 'Synthetic notes' }
  await search.indexDocument({ ...document, id: 'programs' }, [{ text: 'A program has instructions.', section: 'Programs', page: 1 }])
  await search.indexDocument({ ...document, id: 'order' }, [{ text: 'Instructions execute in a sequence.', section: 'Order', page: 2 }])
  await search.indexDocument({ ...document, id: 'locked' }, [{ text: 'program program program SECRET_LOCKED', section: 'Locked', page: 3 }])
  await search.indexDocument({ ...document, id: 'restricted' }, [{ text: 'program program SECRET_RESTRICTED', section: 'Private', page: 4 }])
  return search
}

async function ask(assessResearch: ResearchAssessor, extra: TurnOptions = {}, proposal: Move = { type: 'explain_concept', scope: moduleId }, question = 'Explain this program', text = 'A program has instructions.', reading: { passageId: string } | null = { passageId: 'invented' }) {
  const team = createFakeAgents({ proposal, text, reading })
  const decisions = createMemoryDecisionLogStore()
  const events = await Array.fromAsync(streamTurn({ sessionStudentId: student, body: { event: 'message', text: `/find ${question}` } },
    createMemoryConversationStore({ [student]: 'An' }), { ...team, assessResearch }, {
      passageSearch: await corpus(), retrieval: config, decisions, agenticResearch: {},
      stateVersions: { async read() { return { evidence: [], courseHistoryId: 1 } } }, ...extra,
    }))
  const rows = await decisions.list()
  return { team, events, record: rows.find(row => row.proposedMove === 'retrieve_passages'),
    rendered: team.exchanges.find(exchange => exchange.phase === 'find')?.context }
}

function assessed(input: ResearchAssessmentInput) {
  return { coverage: 'sufficient', supportingPassageIds: input.passages.slice(0, 1).map(passage => passage.id),
    supportingModuleIds: [], conflictingPassageIds: [], next: { type: 'finish' } }
}

it('runs adaptive research for a Find and audits only assessed sources', async () => {
  const search = await corpus()
  const decisions = createMemoryDecisionLogStore()
  const team = createFakeAgents({ proposal: { type: 'explain_concept', scope: moduleId }, text: 'A program executes instructions in sequence.' })
  const assessments: ResearchAssessmentInput[] = []
  const agents = { ...team, async assessResearch(input: ResearchAssessmentInput) {
    assessments.push(structuredClone(input))
    const sufficient = input.passages.some(passage => passage.text.includes('sequence'))
    return { coverage: sufficient ? 'sufficient' : 'partial', supportingPassageIds: input.passages.filter(passage => ['programs', 'order'].includes(passage.documentId)).map(passage => passage.id),
      conflictingPassageIds: [], supportingModuleIds: [], next: sufficient ? { type: 'finish' } : { type: 'search', queries: ['sequence'] } }
  } }
  const events = await Array.fromAsync(streamTurn({ sessionStudentId: student, body: { event: 'message', text: '/find Explain this program' } },
    createMemoryConversationStore({ [student]: 'An' }), agents, { decisions, passageSearch: search, retrieval: config,
      agenticResearch: {}, stateVersions: { async read() { return { evidence: [], courseHistoryId: 1 } } } }))
  const rendered = team.exchanges.find(exchange => exchange.phase === 'find')!.context
  expect(assessments).toHaveLength(2)
  expect(rendered.research).toMatchObject({ route: 'agentic', coverage: 'sufficient', stopReason: 'sufficient' })
  expect(rendered.passages.some(passage => passage.text.includes('sequence'))).toBe(true)
  const retrieval = (await decisions.list()).find(row => row.proposedMove === 'retrieve_passages')!
  expect(retrieval.retrieval?.adaptive).toMatchObject({ route: 'agentic', stopReason: 'sufficient', searchQueries: 2 })
  expect(retrieval.stateVersion).toBe(rendered.learning.stateVersion)
  expect(events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: 'A program executes instructions in sequence.' }])
})

it('keeps the legacy Standard path when the server flag is absent', async () => {
  const assess = vi.fn(assessed)
  const turn = await ask(assess, { agenticResearch: undefined })
  expect(assess).not.toHaveBeenCalled()
  expect(turn.record?.retrieval?.adaptive).toBeUndefined()
  expect(turn.rendered?.research).toBeUndefined()
})

it('keeps an ordinary message out of research', async () => {
  const assess = vi.fn(assessed)
  const team = createFakeAgents({ proposal: { type: 'explain_concept', scope: moduleId }, text: 'A program has instructions.' })
  const decisions = createMemoryDecisionLogStore()
  await Array.fromAsync(streamTurn({ sessionStudentId: student, body: { event: 'message', text: 'Explain this program' } },
    createMemoryConversationStore({ [student]: 'An' }), { ...team, assessResearch: assess }, {
      passageSearch: await corpus(), retrieval: config, decisions, agenticResearch: {},
    }))
  expect(assess).not.toHaveBeenCalled()
  expect((await decisions.list()).some(row => row.proposedMove === 'retrieve_passages')).toBe(false)
})

it('treats every Extra Materials file as readable, whatever module the student has unlocked', async () => {
  const seen: ResearchAssessmentInput[] = []
  const turn = await ask(async input => { seen.push(structuredClone(input)); return assessed(input) })
  expect(seen[0]!.passages.map(passage => passage.documentId)).toEqual(expect.arrayContaining(['locked', 'restricted']))
  expect(turn.record?.retrieval?.adaptive?.stopReason).toBe('sufficient')
})

it('records the simple enabled route as Standard and replaces an invented reading with an assessed passage', async () => {
  const turn = await ask(async input => assessed(input))
  expect(turn.record?.retrieval?.adaptive).toMatchObject({ route: 'standard', stopReason: 'sufficient', searchQueries: 1, assessments: 1 })
  expect(turn.record?.retrieval?.suggestion).toMatchObject({ passageId: turn.record!.retrieval!.handed[0], verdict: 'allow' })
  expect(turn.events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: 'A program has instructions.' }])
})

const notFound = [{ type: 'text', author: 'teacher', delta: 'I couldn\'t find anything about that in the Extra Materials.' }]
const couldNotSearch = [{ type: 'text', author: 'teacher', delta: 'I couldn\'t search the Extra Materials just now. Please try again.' }]

it.each(['partial', 'conflicting', 'insufficient'] as const)('answers from the passages of %s research and tells the Teacher it is incomplete', async coverage => {
  const turn = await ask(async input => ({ ...assessed(input), coverage }))
  const stopReason = coverage === 'partial' ? 'insufficient' : coverage
  expect(turn.rendered?.research).toMatchObject({ coverage, stopReason })
  expect(turn.record?.retrieval?.handed).toHaveLength(1)
  expect(turn.record?.retrieval?.suggestion).toMatchObject({ verdict: 'allow' })
  expect(turn.events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: 'A program has instructions.' }])
})

it.each([
  ['supports none', () => []],
  ['finds conflicting', (input: ResearchAssessmentInput) => input.passages.map(passage => passage.id)],
] as const)('answers from the passages above the threshold when the assessment %s of them', async (_, conflicting) => {
  const turn = await ask(async input => ({ ...assessed(input), coverage: 'conflicting', supportingPassageIds: [], conflictingPassageIds: conflicting(input) }))
  expect(turn.rendered?.passages).toHaveLength(config.maxPassages)
  expect(turn.record?.retrieval?.handed).toHaveLength(config.maxPassages)
  expect(turn.record?.reasonCode).not.toBe('NO_PASSAGE_ABOVE_THRESHOLD')
})

it('says nothing was found only when no passage cleared the threshold', async () => {
  const turn = await ask(async input => ({ ...assessed(input), coverage: 'insufficient' }), { retrieval: { ...config, threshold: 1.1 } })
  expect(turn.events.filter(event => event.type === 'text')).toEqual(notFound)
  expect(turn.team.exchanges).toEqual([])
  expect(turn.record).toMatchObject({ reasonCode: 'NO_PASSAGE_ABOVE_THRESHOLD', retrieval: { handed: [], suggestion: null } })
})

it.each([
  ['invented passage', (input: ResearchAssessmentInput) => ({ ...assessed(input), supportingPassageIds: ['invented'] })],
  ['locked module', (input: ResearchAssessmentInput) => ({ ...assessed(input), next: { type: 'module', moduleIds: ['loops'] } })],
  ['course selector', (input: ResearchAssessmentInput) => ({ ...assessed(input), next: { type: 'search', queries: ['program'], courseId: 'another-course' } })],
] as const)('fails closed for an assessment with %s', async (_, response) => {
  const turn = await ask(async input => response(input))
  expect(turn.record).toMatchObject({ outcome: 'search_failed', retrieval: { adaptive: { stopReason: 'invalid' }, handed: [] } })
  expect(turn.events.filter(event => event.type === 'text')).toEqual(couldNotSearch)
  expect(turn.team.exchanges).toEqual([])
})

it('uses one phase deadline and passes its abort signal to the assessor', async () => {
  let signal: AbortSignal | undefined
  const turn = await ask(async (_, supplied) => { signal = supplied; return new Promise(() => {}) }, { agenticResearch: { limits: { milliseconds: 10 } } })
  expect(signal?.aborted).toBe(true)
  expect(turn.record).toMatchObject({ outcome: 'search_failed', retrieval: { adaptive: { stopReason: 'timeout' } } })
  expect(turn.events.filter(event => event.type === 'text')).toEqual(couldNotSearch)
})

it('reports assessor failure as a failed search, naming the stage that failed', async () => {
  const turn = await ask(async () => { throw new Error('provider unavailable') })
  expect(turn.record).toMatchObject({ outcome: 'search_failed', retrieval: { adaptive: { stopReason: 'failed', failureStage: 'assessment' }, handed: [], suggestion: null } })
})

it('keeps a failed query truthful in the existing retrieval audit row', async () => {
  const search = await corpus()
  const turn = await ask(async input => assessed(input), { passageSearch: { ...search, async search() { throw new Error('index unavailable') } } })
  expect(turn.record).toMatchObject({ outcome: 'search_failed', retrieval: { adaptive: { stopReason: 'failed', failureStage: 'search' }, handed: [], suggestion: null } })
  expect(turn.record?.stateVersion).toMatch(/^[0-9a-f]{64}$/)
  expect(turn.events.filter(event => event.type === 'text')).toEqual(couldNotSearch)
})

it('answers from partly supported research when the shared budget ends', async () => {
  const turn = await ask(async input => ({ ...assessed(input), coverage: 'partial', next: { type: 'search', queries: ['sequence'] } }), { agenticResearch: { limits: { assessments: 1 } } })
  expect(turn.record?.retrieval?.adaptive).toMatchObject({ stopReason: 'budget', assessments: 1, searchQueries: 1 })
  expect(turn.record?.retrieval?.handed).toHaveLength(1)
  expect(turn.record?.retrieval?.suggestion).toMatchObject({ verdict: 'allow' })
})

it('reads public materials through an allowed module action without exposing its quiz or solutions', async () => {
  const seen: ResearchAssessmentInput[] = []
  const turn = await ask(async input => {
    seen.push(structuredClone(input))
    return { coverage: input.moduleContents.length ? 'sufficient' : 'insufficient', supportingPassageIds: [],
      supportingModuleIds: input.moduleContents.map(module => module.id), conflictingPassageIds: [],
      next: input.moduleContents.length ? { type: 'finish' } : { type: 'module', moduleIds: [moduleId] } }
  })
  expect(seen).toHaveLength(2)
  expect(seen[0]!.allowedModules.map(module => module.id)).not.toContain('loops')
  expect(seen[1]!.moduleContents[0]).toEqual({ id: moduleId, title: expect.any(String), text: expect.any(String) })
  expect(JSON.stringify(seen.map(({ allowedModules, moduleContents }) => ({ allowedModules, moduleContents })))).not.toMatch(/referenceSolution|correctIndex|hintLadder/)
  // A Find answers from Extra Materials: the passages that cleared the threshold, though the assessor supported none.
  expect(turn.record?.retrieval?.handed).toHaveLength(config.maxPassages)
})

it('keeps final disclosure protection with research enabled and move checks disabled', async () => {
  const turn = await ask(async input => assessed(input), { verifyShieldOn: false }, undefined, undefined, 'Write it as: return "Hello, " + name', null)
  expect(turn.events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: 'The Teacher agent could not answer just now. Please try again.' }])
})
