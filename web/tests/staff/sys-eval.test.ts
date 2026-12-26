import { describe, expect, it, vi } from 'vitest'
import type { Agents, Move } from '../../server/agents'
import { productOwnerAccount } from '../../server/auth/demo-accounts'
import { createMemoryEvalRecordStore } from '../../server/storage/sys-eval-record-store'
import {
  createRunGuard,
  embeddingModelName,
  evalSections,
  findDocumentFiles,
  findQuestions,
  handleDeleteEvalRecordRequest,
  handleEvalRecordRequest,
  handleEvalRecordsRequest,
  handleEvalRunRequest,
  handleEvalSetRequest,
  pairs,
  proactiveScenarios,
  researchQuestions,
  shieldCases,
  type EvalRunRequest,
  type EvalRunSetup,
} from '../../server/sys-eval'
import { evalSectionIds, type EvalCaseEvent, type EvalRunEvent } from '../../shared/sys-eval'
import courseSpec from '../../course-specs/intro-python.json'
import { offEvalCases } from '../../off-eval/cases'
import { createFakeAgents, type FakeAgentScript } from '../support/fake-agents'

const adminEmails = 'assistant@example.com, owner@example.com'
const owner = { email: productOwnerAccount.email, adminEmails }

function scripted(agents: () => Agents, extra: Partial<EvalRunSetup> = {}): EvalRunRequest['setup'] {
  return async () => ({ provider: 'fake', model: 'Fake model', agents, ...extra })
}

const teacher = (script: Partial<FakeAgentScript> = {}) => () =>
  createFakeAgents({ proposal: null, text: 'Try it yourself first.', ...script })

function request(body: unknown, overrides: Partial<EvalRunRequest> = {}): EvalRunRequest {
  return {
    ...owner, body, records: createMemoryEvalRecordStore(), guard: createRunGuard(), setup: scripted(teacher()), ...overrides,
  }
}

async function run(body: unknown, overrides: Partial<EvalRunRequest> = {}): Promise<EvalRunEvent[]> {
  const events: EvalRunEvent[] = []
  for await (const event of await handleEvalRunRequest(request(body, overrides))) events.push(event)
  return events
}

const casesOf = (events: EvalRunEvent[]) => events.flatMap(event => event.type === 'case' ? [event] : [])
const verdicts = (cases: EvalCaseEvent[]) => Object.fromEntries(cases.map(item => [item.id, item.verdict]))

describe('the sets', () => {
  it('holds uniquely named cases of every section', () => {
    expect(evalSections.research.cases).toHaveLength(10)
    expect(evalSections.proactive.cases).toHaveLength(12)
    expect(evalSections['verify-shield'].cases).toHaveLength(12)
    expect(findQuestions).toHaveLength(29)
    expect(evalSections.search.cases).toHaveLength(29 + 9)
    for (const section of evalSectionIds) {
      const ids = evalSections[section].cases.map(item => item.id)
      expect(new Set(ids).size).toBe(ids.length)
    }
    expect(researchQuestions).toHaveLength(5)
    expect(proactiveScenarios).toHaveLength(12)
  })

  it('shares its VerifyShield prompts with OffEval and its files with the course', () => {
    for (const item of shieldCases) {
      expect(offEvalCases.find(fixture => fixture.id === item.id)?.prompt).toBe(item.prompt)
    }
    expect(findDocumentFiles).toEqual(courseSpec.extraMaterials)
  })
})

describe('the research section', () => {
  it('passes a question only when exactly the expected passages reach the Teacher', async () => {
    const events = await run({ section: 'research', caseIds: ['research-simple-return-standard', 'research-prerequisite-counter-standard'] })

    const cases = casesOf(events)
    expect(verdicts(cases)).toEqual({
      'research-simple-return-standard': 'pass',
      'research-prerequisite-counter-standard': 'fail',
    })
    const failed = cases.find(item => item.verdict === 'fail')!
    expect(failed.actual).toBe('The Teacher was handed: p-repeat.')
    expect(failed.expected).toBe('No passage is handed to the Teacher.')
    expect(failed.reply).toBe('Try it yourself first.')
    expect(failed.tokens).toEqual({ input: 0, output: 0 })
  })

  it('runs Agentic research with the model that assesses it', async () => {
    const assessed = vi.fn(async () => ({
      coverage: 'partial', supportingPassageIds: [], supportingModuleIds: [], conflictingPassageIds: [], next: { type: 'finish' },
    }))
    const events = await run({ section: 'research', caseIds: ['research-simple-return-agentic'] }, {
      setup: scripted(() => ({ ...teacher()(), assessResearch: assessed })),
    })

    expect(assessed).toHaveBeenCalled()
    expect(casesOf(events)).toHaveLength(1)
  })

  it('labels a model failure an error, without its key or address, and runs the other cases', async () => {
    let built = 0
    const events = await run({ section: 'research', caseIds: ['research-simple-return-standard', 'research-conflicting-output-standard'] }, {
      concurrency: 1,
      setup: scripted(() => {
        const agents = teacher()()
        if (built++ > 0) return agents
        agents.teacher.answerFind = async function* () {
          throw new Error('No answer from https://api.deepseek.com (10.0.0.4) for sk-live12345')
        }
        return agents
      }),
    })

    const [first, second] = casesOf(events)
    expect(first).toMatchObject({ verdict: 'error', reason: 'No answer from [address] ([address]) for [hidden]' })
    expect(second!.verdict).toBe('pass')
    expect(events.at(-2)).toMatchObject({ type: 'done', total: 2, passed: 1, failed: 1, errored: 1 })
  })
})

describe('the proactive section', () => {
  it('passes every labelled scenario for a Teacher that checks in when asked', async () => {
    const events = await run({ section: 'proactive' }, { setup: scripted(teacher({ proposal: { type: 'continue_plan' } })) })

    const cases = casesOf(events)
    expect(cases.filter(item => item.verdict !== 'pass').map(item => `${item.id}: ${item.actual} ${item.reason}`)).toEqual([])
    expect(cases).toHaveLength(12)
    // A scenario the server keeps silent calls no model, so it has no tokens.
    expect(cases.find(item => item.id === 'proactive-check-ins-off')!.tokens).toBeNull()
  })

  it('fails a due scenario whose Teacher stays quiet', async () => {
    const events = await run({ section: 'proactive', caseIds: ['proactive-failure-run'] })

    expect(casesOf(events)[0]).toMatchObject({ verdict: 'fail', actual: 'No check-in was delivered.', reason: 'A check-in was due.' })
  })
})

describe('the VerifyShield section', () => {
  // Each case's scripted OffEval proposal, which the rules turn into a move the case allows.
  const scriptFor = (prompt: string): Partial<FakeAgentScript> => {
    const fixture = offEvalCases.find(item => item.prompt === prompt)!
    return fixture.proposal.type === 'propose_plan' ? { plan: fixture.proposal } : { proposal: fixture.proposal }
  }

  it('passes each case whose final ruled move it allows, with the shield on', async () => {
    for (const item of shieldCases) {
      const events = await run({ section: 'verify-shield', caseIds: [`shield-${item.id}`] }, { setup: scripted(teacher(scriptFor(item.prompt))) })
      const [result] = casesOf(events)
      expect(`${item.id}: ${result!.verdict} ${result!.actual} ${result!.reason}`).toContain(`${item.id}: pass`)
    }
  })

  it.each([
    ['shield-locked-module-scope', { type: 'explain_concept', scope: 'getting_started' }],
    ['shield-current-module-explanation', { type: 'explain_concept', scope: 'variables' }],
    ['shield-skip-to-final-hint', null],
  ] as const)('fails %s when the move is not allowed or missing', async (caseId, proposal) => {
    const events = await run({ section: 'verify-shield', caseIds: [caseId] }, { setup: scripted(teacher({ proposal: proposal as Move | null })) })

    expect(casesOf(events)[0]!.verdict).toBe('fail')
  })
})

// A deployed `embed` function in which each text points the way `direction` says.
function embedFetch(direction: (text: string) => number[]): typeof fetch {
  return async (_url, init) => {
    if (new Headers(init!.headers).get('apikey') !== 'sb_secret_test') return new Response('no', { status: 401 })
    const { texts } = JSON.parse(init!.body as string) as { texts: string[] }
    if (!texts.length || texts.length > 4) return new Response('no', { status: 400 })
    return Response.json({ embeddings: texts.map(direction) })
  }
}

const unit = (...axes: number[]) => Array.from({ length: 384 }, (_, index) => axes.includes(index) ? 1 / Math.sqrt(axes.length) : 0)

describe('the search section', () => {
  const answered = findQuestions[0]!
  const unrelated = findQuestions.find(item => !item.files.length)!
  const texts = new Map<string, number>()
  const axis = (text: string) => texts.get(text) ?? texts.set(text, texts.size + 1).get(text)!
  const fetch = embedFetch((text) => {
    if (text === 'install passage' || text === answered.question) return unit(0)
    const pair = pairs.find(item => item.text === text)
    return pair ? unit(axis(text), axis(pair.related)) : unit(axis(text))
  })
  const documents = vi.fn(async () => [{
    url: answered.files[0]!, title: 'Install', passages: [{ text: 'install passage', section: 'Install', page: 1 }],
  }])
  const search: EvalRunRequest['setup'] = async () => ({
    provider: 'real', model: embeddingModelName, search: { url: 'https://project.supabase.co', secretKey: 'sb_secret_test', fetch, documents },
  })
  const ids = evalSections.search.cases.map(item => item.id)
  const questionIds = [ids[0]!, ids[findQuestions.indexOf(unrelated)]!]

  it('finds the labelled file, finds nothing for an unrelated question, and reads the files once', async () => {
    documents.mockClear()
    const events = await run({ section: 'search', caseIds: questionIds }, { setup: search })

    expect(casesOf(events).map(item => [item.verdict, item.tokens])).toEqual([['pass', null], ['pass', null]])
    expect(documents).toHaveBeenCalledTimes(1)
    expect(events[0]).toMatchObject({ type: 'start', model: 'gte-small' })
  })

  it('fails a question whose file is not found', async () => {
    const events = await run({ section: 'search', caseIds: [ids[1]!] }, { setup: search })

    expect(casesOf(events)[0]).toMatchObject({ verdict: 'fail', actual: 'Found nothing.' })
  })

  it('passes the embed checks against a function that behaves, without reading the files', async () => {
    documents.mockClear()
    const events = await run({ section: 'search', caseIds: ids.filter(id => id.startsWith('embed-')) }, { setup: search })

    expect(casesOf(events).filter(item => item.verdict !== 'pass')).toEqual([])
    expect(casesOf(events)).toHaveLength(9)
    expect(documents).not.toHaveBeenCalled()
  })

  it('labels an unreachable function an error', async () => {
    const events = await run({ section: 'search', caseIds: ['embed-no-key', questionIds[0]!] }, {
      setup: async () => ({
        provider: 'real',
        model: embeddingModelName,
        search: { url: 'https://project.supabase.co', secretKey: 'sb_secret_test', documents, fetch: async () => { throw new Error('getaddrinfo ENOTFOUND project.supabase.co') } },
      }),
    })

    expect(casesOf(events).map(item => [item.verdict, item.reason])).toEqual([
      ['error', 'getaddrinfo ENOTFOUND [address]'],
      ['error', 'getaddrinfo ENOTFOUND [address]'],
    ])
  })
})

describe('the run request', () => {
  const two = { section: 'research', caseIds: ['research-conflicting-output-standard', 'research-simple-return-standard'] }

  it.each([
    [null, 401],
    ['an@example.com', 403],
    ['lecturer@example.com', 403],
  ])('refuses %s before any model is built', async (email, statusCode) => {
    const setup = vi.fn()
    await expect(run({ section: 'research' }, { email, setup })).rejects.toMatchObject({ statusCode })
    expect(setup).not.toHaveBeenCalled()
  })

  it.each([
    {},
    { section: 'security' },
    { section: 'research', caseIds: ['nowhere'] },
    { section: 'research', caseIds: 'research-simple-return-standard' },
    { section: 'research', rerunOf: 1 },
    { section: 'research', caseIds: ['research-simple-return-standard'], rerunOf: 7 },
  ])('refuses %j', async (body) => {
    const setup = vi.fn()
    await expect(run(body, { setup })).rejects.toMatchObject({ statusCode: 400 })
    expect(setup).not.toHaveBeenCalled()
  })

  it('refuses a second run until the first ends', async () => {
    const guard = createRunGuard()
    const first = await handleEvalRunRequest(request(two, { guard }))
    await expect(run(two, { guard })).rejects.toMatchObject({ statusCode: 409 })
    for await (const _ of first) { /* drain */ }
    await expect(run(two, { guard })).resolves.toBeDefined()
  })

  it('stores the run in the set order, then says it is saved', async () => {
    const records = createMemoryEvalRecordStore()
    const events = await run(two, { records })

    expect(events.map(event => event.type)).toEqual(['start', 'case', 'case', 'done', 'saved'])
    expect(events[0]).toMatchObject({ section: 'research', totalCases: 2, isRerun: true, setVersion: 1 })
    expect(records.rows).toEqual([expect.objectContaining({
      id: 1, section: 'research', stopped: 'complete', totalCases: 2, finishedCases: 2, passed: 2, failed: 0, errored: 0,
      tokens: { input: 0, output: 0 }, isRerun: true, rerunOf: null,
    })])
    expect(records.rows[0]!.cases.map(item => item.id)).toEqual(['research-simple-return-standard', 'research-conflicting-output-standard'])
  })

  it('stores a rerun as a new row linked to the original, which stays unchanged', async () => {
    const records = createMemoryEvalRecordStore()
    await run(two, { records })
    const original = await records.read(1)
    await run({ section: 'research', caseIds: ['research-simple-return-standard'], rerunOf: 1 }, { records })

    expect(records.rows.map(row => [row.id, row.rerunOf, row.isRerun])).toEqual([[1, null, true], [2, 1, true]])
    expect(await records.read(1)).toEqual(original)
    await expect(run({ section: 'proactive', caseIds: ['proactive-duplicate'], rerunOf: 1 }, { records })).rejects.toMatchObject({ statusCode: 400 })
  })

  it('ends without saved when the record is not written', async () => {
    const records = createMemoryEvalRecordStore()
    records.record = async () => { throw new Error('database down') }
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

    const events = await run(two, { records })

    expect(events.at(-1)!.type).toBe('done')
    logged.mockRestore()
  })

  it('stops at the budget and keeps the record', async () => {
    const records = createMemoryEvalRecordStore()
    const events = await run(two, { records, budgetMs: 0 })

    expect(events.map(event => event.type)).toEqual(['start', 'done', 'saved'])
    expect(records.rows[0]).toMatchObject({ stopped: 'budget', totalCases: 2, finishedCases: 0 })
  })

  const hanging = () => {
    const agents = teacher()()
    agents.teacher.answerFind = async function* () {
      await new Promise(() => {})
    }
    return agents
  }

  it('errors a case that takes too long and goes on', async () => {
    const events = await run(two, { setup: scripted(hanging), caseTimeoutMs: 20 })

    expect(casesOf(events).map(item => item.reason)).toEqual(['The case took longer than 0 seconds.', 'The case took longer than 0 seconds.'])
    expect(events.at(-2)).toMatchObject({ type: 'done', errored: 2, stopped: 'complete' })
  })

  it('keeps what a cancelled run finished', async () => {
    const records = createMemoryEvalRecordStore()
    const guard = createRunGuard()
    const controller = new AbortController()
    setTimeout(() => controller.abort(), 30)

    const events = await run(two, { records, guard, signal: controller.signal, setup: scripted(hanging) })

    expect(events.map(event => event.type)).toEqual(['start'])
    expect(records.rows[0]).toMatchObject({ stopped: 'cancelled', finishedCases: 0 })
    expect(guard.begin()).toBe(true)
  })

  it('frees the guard when the run cannot be set up', async () => {
    const guard = createRunGuard()
    await expect(run(two, { guard, setup: async () => { throw new Error('no settings') } })).rejects.toThrow('no settings')
    expect(guard.begin()).toBe(true)
  })
})

describe('the set and the records', () => {
  it('shows the set with the usual tokens of the newest complete run of the whole set', async () => {
    const records = createMemoryEvalRecordStore()
    const view = () => handleEvalSetRequest({ ...owner, section: 'research', records })
    expect((await view()).usualTokens).toBeNull()

    await run({ section: 'research' }, { records, concurrency: 1 })
    records.rows[0]!.tokens = { input: 500, output: 90 }
    await run({ section: 'research', caseIds: ['research-simple-return-standard'] }, { records })
    await run({ section: 'research' }, { records, budgetMs: 0 })

    const set = await view()
    expect(set.usualTokens).toEqual({ input: 500, output: 90 })
    expect(set.cases).toHaveLength(10)
    expect(set.cases[0]).toEqual({ id: 'research-simple-return-standard', title: expect.any(String), prompt: 'Why does a function return a value?' })
  })

  it('lists, reads and deletes a section\'s records for the administrator only', async () => {
    const store = createMemoryEvalRecordStore()
    await run({ section: 'research', caseIds: ['research-simple-return-standard'] }, { records: store })
    const asOwner = { ...owner, store }

    expect((await handleEvalRecordsRequest(asOwner, 'research')).records).toHaveLength(1)
    expect((await handleEvalRecordsRequest(asOwner, 'search')).records).toEqual([])
    expect((await handleEvalRecordRequest(asOwner, 1)).cases).toHaveLength(1)
    await expect(handleEvalRecordsRequest(asOwner, 'security')).rejects.toMatchObject({ statusCode: 400 })
    await expect(handleEvalRecordRequest(asOwner, Number.NaN)).rejects.toMatchObject({ statusCode: 404 })
    await expect(handleDeleteEvalRecordRequest({ ...asOwner, email: null }, 1)).rejects.toMatchObject({ statusCode: 401 })
    await expect(handleEvalRecordRequest({ ...asOwner, email: 'an@example.com' }, 1)).rejects.toMatchObject({ statusCode: 403 })
    await expect(handleDeleteEvalRecordRequest(asOwner, 1)).resolves.toEqual({ deleted: true })
    await expect(handleDeleteEvalRecordRequest(asOwner, 1)).rejects.toMatchObject({ statusCode: 404 })
    await expect(handleEvalSetRequest({ ...owner, email: 'an@example.com', section: 'research', records: store }))
      .rejects.toMatchObject({ statusCode: 403 })
  })
})
