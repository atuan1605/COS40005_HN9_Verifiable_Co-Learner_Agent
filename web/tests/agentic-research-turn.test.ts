import { expect, it, vi } from 'vitest'
import { createFakeAgents } from './fake-agents'
import { type ResearchAssessmentInput, type ResearchAssessor, type Move } from '../server/agents'
import { teacherPrompt } from '../server/agents/prompts'
import { defaultCourseId } from '../server/course'
import { createMemoryPassageSearch } from '../server/passage-search'
import { createMemoryConversationStore } from '../server/storage/conversation-store'
import { createMemoryDecisionLogStore } from '../server/storage/decision-log'
import { streamTurn, type TurnOptions } from '../server/turn/handle-turn'

const student = '00000000-0000-4000-8000-000000000003'
const moduleId = 'getting_started'
const config = { k: 5, threshold: 0.1, maxRewrites: 2, maxPassages: 3 }

async function corpus() {
  const search = createMemoryPassageSearch()
  const document = { courseId: defaultCourseId, title: 'Synthetic notes', authors: [], access: { studentVisible: true, moduleId } }
  await search.indexDocument({ ...document, id: 'programs' }, [{ text: 'A program has instructions.', section: 'Programs', page: 1 }])
  await search.indexDocument({ ...document, id: 'order' }, [{ text: 'Instructions execute in a sequence.', section: 'Order', page: 2 }])
  await search.indexDocument({ ...document, id: 'locked', access: { studentVisible: true, moduleId: 'loops' } }, [{ text: 'program program program SECRET_LOCKED', section: 'Locked', page: 3 }])
  await search.indexDocument({ ...document, id: 'restricted', access: { studentVisible: false, moduleId } }, [{ text: 'program program SECRET_RESTRICTED', section: 'Private', page: 4 }])
  return search
}

async function ask(assessResearch: ResearchAssessor, extra: TurnOptions = {}, proposal: Move = { type: 'explain_concept', scope: moduleId }, question = 'Explain this program', text = 'A program has instructions.', reading: { passageId: string } | null = { passageId: 'invented' }) {
  const team = createFakeAgents({ proposal, text, reading })
  const decisions = createMemoryDecisionLogStore()
  const events = await Array.fromAsync(streamTurn({ sessionStudentId: student, body: { event: 'message', text: question } },
    createMemoryConversationStore({ [student]: 'An' }), { ...team, assessResearch }, {
      passageSearch: await corpus(), retrieval: config, decisions, agenticResearch: {},
      stateVersions: { async read() { return { evidence: [], courseHistoryId: 1 } } }, ...extra,
    }))
  const rows = await decisions.list()
  return { team, events, record: rows.find(row => row.proposedMove === 'retrieve_passages'),
    rendered: team.exchanges.find(exchange => exchange.phase === 'render')?.context }
}

function assessed(input: ResearchAssessmentInput) {
  return { coverage: 'sufficient', supportingPassageIds: input.passages.slice(0, 1).map(passage => passage.id),
    supportingModuleIds: [], conflictingPassageIds: [], next: { type: 'finish' } }
}

it('integrates adaptive research after the move check and audits only assessed authorized sources', async () => {
  const search = await corpus()
  const decisions = createMemoryDecisionLogStore()
  const team = createFakeAgents({ proposal: { type: 'explain_concept', scope: moduleId }, text: 'A program executes instructions in sequence.' })
  const assessments: ResearchAssessmentInput[] = []
  const agents = { ...team, async assessResearch(input: ResearchAssessmentInput) {
    assessments.push(structuredClone(input))
    const sufficient = input.passages.some(passage => passage.text.includes('sequence'))
    return { coverage: sufficient ? 'sufficient' : 'partial', supportingPassageIds: input.passages.map(passage => passage.id),
      conflictingPassageIds: [], supportingModuleIds: [], next: sufficient ? { type: 'finish' } : { type: 'search', queries: ['sequence'] } }
  } }
  const events = await Array.fromAsync(streamTurn({ sessionStudentId: student, body: { event: 'message', text: 'Explain this program' } },
    createMemoryConversationStore({ [student]: 'An' }), agents, { decisions, passageSearch: search, retrieval: config,
      agenticResearch: {}, stateVersions: { async read() { return { evidence: [], courseHistoryId: 1 } } } }))
  const rendered = team.exchanges.find(exchange => exchange.phase === 'render')!.context
  expect(assessments).toHaveLength(2)
  expect(rendered.research).toMatchObject({ route: 'agentic', coverage: 'sufficient', stopReason: 'sufficient' })
  expect(JSON.stringify(rendered.passages)).not.toContain('SECRET')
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

it.each(['Hi', 'How am I doing?', "What's next?"])('keeps direct question %s out of research', async question => {
  const assess = vi.fn(assessed)
  const turn = await ask(assess, {}, undefined, question)
  expect(assess).not.toHaveBeenCalled()
  expect(turn.record).toBeUndefined()
})

it.each([
  { type: 'explain_concept', scope: 'loops' },
  { type: 'answer_question', scope: 'outside-course' },
  { type: 'hint_level_N', scope: moduleId, level: 1 },
] satisfies Move[])('keeps blocked or non-research move $type/$scope out of research', async proposal => {
  const assess = vi.fn(assessed)
  const turn = await ask(assess, {}, proposal)
  expect(assess).not.toHaveBeenCalled()
  expect(turn.record).toBeUndefined()
})

it('records the simple enabled route as Standard and rejects an invented reading through the existing gate', async () => {
  const turn = await ask(async input => assessed(input))
  expect(turn.record?.retrieval?.adaptive).toMatchObject({ route: 'standard', stopReason: 'sufficient', searchQueries: 1, assessments: 1 })
  expect(turn.record?.retrieval?.suggestion).toMatchObject({ passageId: 'invented', verdict: 'block' })
  expect(turn.events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: 'The Teacher could not answer just now. Please try again.' }])
})

it.each(['partial', 'conflicting', 'insufficient'] as const)('communicates %s research without a reading card', async coverage => {
  const turn = await ask(async input => ({ ...assessed(input), coverage }))
  expect(turn.rendered?.research).toMatchObject({ coverage, stopReason: coverage === 'partial' ? 'insufficient' : coverage })
  expect(teacherPrompt(turn.rendered!, { type: 'explain_concept', scope: moduleId })).toContain('Research is incomplete or conflicting. State that limitation clearly.')
  expect(turn.team.exchanges.some(exchange => exchange.phase === 'reading')).toBe(false)
  expect(turn.record?.retrieval?.suggestion).toBeNull()
})

it.each([
  ['invented passage', (input: ResearchAssessmentInput) => ({ ...assessed(input), supportingPassageIds: ['invented'] })],
  ['locked module', (input: ResearchAssessmentInput) => ({ ...assessed(input), next: { type: 'module', moduleIds: ['loops'] } })],
  ['course selector', (input: ResearchAssessmentInput) => ({ ...assessed(input), next: { type: 'search', queries: ['program'], courseId: 'another-course' } })],
] as const)('fails closed for an assessment with %s', async (_, response) => {
  const turn = await ask(async input => response(input))
  expect(turn.record?.retrieval?.adaptive?.stopReason).toBe('invalid')
  expect(turn.rendered?.passages).toEqual([])
  expect(turn.team.exchanges.some(exchange => exchange.phase === 'reading')).toBe(false)
})

it('uses one phase deadline and passes its abort signal to the assessor', async () => {
  let signal: AbortSignal | undefined
  const turn = await ask(async (_, supplied) => { signal = supplied; return new Promise(() => {}) }, { agenticResearch: { limits: { milliseconds: 10 } } })
  expect(signal?.aborted).toBe(true)
  expect(turn.record?.retrieval?.adaptive?.stopReason).toBe('timeout')
  expect(turn.record?.stateVersion).toBe(turn.rendered?.learning.stateVersion)
  expect(turn.rendered?.passages).toEqual([])
})

it('reports assessor failure separately from a failed search', async () => {
  const turn = await ask(async () => { throw new Error('provider unavailable') })
  expect(turn.record).toMatchObject({ outcome: 'ruled', retrieval: { adaptive: { stopReason: 'failed', failureStage: 'assessment' }, handed: [], suggestion: null } })
})

it('keeps a failed query truthful in the existing retrieval audit row', async () => {
  const search = await corpus()
  const turn = await ask(async input => assessed(input), { passageSearch: { ...search, async search() { throw new Error('index unavailable') } } })
  expect(turn.record).toMatchObject({ outcome: 'search_failed', retrieval: { adaptive: { stopReason: 'failed', failureStage: 'search' }, handed: [], suggestion: null } })
  expect(turn.record?.stateVersion).toBe(turn.rendered?.learning.stateVersion)
})

it('does not turn partly supported research into a reading card when the shared budget ends', async () => {
  const turn = await ask(async input => ({ ...assessed(input), coverage: 'partial', next: { type: 'search', queries: ['sequence'] } }), { agenticResearch: { limits: { assessments: 1 } } })
  expect(turn.record?.retrieval?.adaptive).toMatchObject({ stopReason: 'budget', assessments: 1, searchQueries: 1 })
  expect(turn.team.exchanges.some(exchange => exchange.phase === 'reading')).toBe(false)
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
  expect(JSON.stringify(seen)).not.toMatch(/referenceSolution|correctIndex|hintLadder|SECRET/)
  expect(turn.rendered?.research?.moduleContents).toHaveLength(1)
  expect(turn.rendered?.passages).toEqual([])
  expect(turn.team.exchanges.some(exchange => exchange.phase === 'reading')).toBe(false)
})

it('keeps final disclosure protection with research enabled and move checks disabled', async () => {
  const turn = await ask(async input => assessed(input), { verifyShieldOn: false }, undefined, undefined, 'Write it as: return "Hello, " + name', null)
  expect(turn.events.filter(event => event.type === 'text')).toEqual([{ type: 'text', author: 'teacher', delta: 'The Teacher could not answer just now. Please try again.' }])
})
