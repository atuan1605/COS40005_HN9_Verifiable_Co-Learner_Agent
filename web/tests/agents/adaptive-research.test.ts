import { describe, expect, it } from 'vitest'
import { researchOperation, type ResearchAssessment, type ResearchAssessmentInput } from '../../server/agents'
import { createMemoryPassageSearch } from '../../server/passage-search'

const config = { k: 5, threshold: 0.1, maxRewrites: 2, maxPassages: 3 }
const scope = { courseId: 'python', moduleName: 'Loops' }

async function corpus() {
  const search = createMemoryPassageSearch()
  await search.indexDocument({ id: 'notes', courseId: 'python', title: 'Notes', authors: [], access: { moduleId: 'loops', studentVisible: true } },
    [{ text: 'question a b c loop evidence', section: 'Loop', page: 1 }])
  return search
}

const assessment = (overrides: Partial<ResearchAssessment> = {}): ResearchAssessment => ({
  coverage: 'partial', supportingPassageIds: [], conflictingPassageIds: [], supportingModuleIds: [], next: { type: 'finish' }, ...overrides,
})

describe('evidence-dependent Teacher research', () => {
  it.each([false, true])('chooses another query only when initial coverage is missing (initially complete: %s)', async (complete) => {
    const search = createMemoryPassageSearch()
    const document = { courseId: 'python', title: 'Notes', authors: [], access: { moduleId: 'loops', studentVisible: true } }
    await search.indexDocument({ ...document, id: 'loops' }, [{ text: complete ? 'A loop visits each index value.' : 'A loop repeats work.', section: 'Loop', page: 1 }])
    await search.indexDocument({ ...document, id: 'indices' }, [{ text: 'An index identifies a value.', section: 'Index', page: 2 }])
    const seen: ResearchAssessmentInput[] = []
    const result = await researchOperation(scope, 'Explain the loop issue', [], search, config, undefined, {
      moduleIds: ['loops'], modules: [],
      async assess(input) {
        seen.push(structuredClone(input))
        const enough = input.passages.some(passage => passage.text.includes('index'))
        return {
          coverage: enough ? 'sufficient' : 'partial',
          supportingPassageIds: input.passages.map(passage => passage.id),
          supportingModuleIds: [], conflictingPassageIds: [],
          next: enough ? { type: 'finish' } : { type: 'search', queries: ['index value'] },
        }
      },
    })
    expect(result.adaptive?.route).toBe(complete ? 'standard' : 'agentic')
    expect(result.adaptive?.stopReason).toBe('sufficient')
    expect(seen).toHaveLength(complete ? 1 : 2)
    expect(result.rounds.map(round => round.query)).toEqual(complete ? ['Explain the loop issue'] : ['Explain the loop issue', 'index value'])
    expect(result.passages.some(passage => passage.text.includes('index'))).toBe(true)
  })

  it('caps rounds, query count and assessments even when configured above their ceilings', async () => {
    let calls = 0
    const result = await researchOperation(scope, 'question', [], await corpus(), config, undefined, {
      moduleIds: ['loops'], modules: [], limits: { rounds: 99, queries: 99, assessments: 99 },
      async assess() { return assessment({ next: { type: 'search', queries: [`a${++calls}`, `b${calls}`] } }) },
    })
    expect(result.adaptive).toMatchObject({ stopReason: 'budget', rounds: 3, searchQueries: 4, toolCalls: 4, assessments: 3 })
    expect(result.rounds).toHaveLength(4)
    expect(result.passages).toEqual([])
  })

  it('shares the eight-tool budget across module reads and parallel searches', async () => {
    const ids = ['loops', 'lists', 'functions', 'variables']
    let calls = 0
    const result = await researchOperation(scope, 'question', [], await corpus(), config, undefined, {
      moduleIds: ids, modules: ids.map(id => ({ id, title: id, text: 'Public material.' })), limits: { tools: 99 },
      async assess() {
        return assessment({ next: ++calls === 1 ? { type: 'module', moduleIds: ids } : { type: 'search', queries: ['a', 'b', 'c'] } })
      },
    })
    expect(result.adaptive).toMatchObject({ stopReason: 'budget', rounds: 3, searchQueries: 4, toolCalls: 8, assessments: 3 })
    expect(result.adaptive?.steps.filter(step => step.kind === 'module')).toHaveLength(4)
  })

  it('runs independent queries together and never exceeds a reduced query/tool budget', async () => {
    const store = await corpus()
    const bothStarted = Promise.withResolvers<void>()
    let concurrent = 0, most = 0, calls = 0
    const search = { ...store, async search(...args: Parameters<typeof store.search>) {
      if (args[1] !== 'question') {
        concurrent++
        most = Math.max(most, concurrent)
        if (concurrent === 2) bothStarted.resolve()
        await bothStarted.promise
      }
      const result = await store.search(...args)
      if (args[1] !== 'question') concurrent--
      return result
    } }
    const result = await researchOperation(scope, 'question', [], search, config, undefined, {
      moduleIds: ['loops'], modules: [], limits: { queries: 3, tools: 3, milliseconds: 1000 },
      async assess() { return assessment({ next: ++calls === 1 ? { type: 'search', queries: ['a', 'b', 'c'] } : { type: 'finish' } }) },
    })
    expect(most).toBe(2)
    expect(result.rounds.map(round => round.query)).toEqual(['question', 'a', 'b'])
    expect(result.adaptive?.toolCalls).toBe(3)
  })

  it.each(['unknown-id', 'closed-module', 'unknown-tool', 'false-support'])('refuses %s without handing on unchecked evidence', async (violation) => {
    const result = await researchOperation(scope, 'question', [], await corpus(), config, undefined, {
      moduleIds: ['loops'], modules: [{ id: 'locked', title: 'Locked', text: 'SECRET' }],
      async assess() {
        if (violation === 'unknown-id') return assessment({ supportingPassageIds: ['invented'] })
        if (violation === 'closed-module') return assessment({ next: { type: 'module', moduleIds: ['locked'] } })
        if (violation === 'unknown-tool') return { ...assessment(), next: { type: 'write_mastery' } }
        return assessment({ coverage: 'sufficient' })
      },
    })
    expect(result.adaptive).toMatchObject({ stopReason: 'invalid', toolCalls: 1 })
    expect(result.passages).toEqual([])
    expect(result.moduleContents).toEqual([])
    expect(JSON.stringify(result)).not.toContain('SECRET')
  })

  it('does not pass contradictory evidence or unsupported claims to the Teacher', async () => {
    const result = await researchOperation(scope, 'question', [], await corpus(), config, undefined, {
      moduleIds: ['loops'], modules: [],
      async assess(input) { return assessment({ coverage: 'conflicting', conflictingPassageIds: input.passages.map(passage => passage.id) }) },
    })
    expect(result.adaptive).toMatchObject({ stopReason: 'conflicting', coverage: 'conflicting' })
    expect(result.passages).toEqual([])
  })

  it.each(['sufficient', 'partial'] as const)('refuses an unauthorized next action before accepting %s support', async (coverage) => {
    const result = await researchOperation(scope, 'question', [], await corpus(), config, undefined, {
      moduleIds: ['loops'], modules: [],
      async assess(input) {
        return assessment({ coverage, supportingPassageIds: input.passages.map(passage => passage.id), next: { type: 'module', moduleIds: ['locked'] } })
      },
    })
    expect(result.adaptive?.stopReason).toBe('invalid')
    expect(result.passages).toEqual([])
  })

  it('keeps the assessed text if re-ingestion replaces a source before a later assessment fails', async () => {
    const store = await corpus()
    let calls = 0
    const result = await researchOperation(scope, 'question', [], store, config, undefined, {
      moduleIds: ['loops'], modules: [],
      async assess(input) {
        if (++calls > 1) throw new Error('Assessment failed')
        const supported = input.passages.map(passage => passage.id)
        await store.indexDocument({ id: 'notes', courseId: 'python', title: 'Replacement', authors: [], access: { moduleId: 'loops', studentVisible: true } },
          [{ text: 'replacement UNASSESSED NEW EVIDENCE', section: 'New', page: 2 }])
        return assessment({ supportingPassageIds: supported, next: { type: 'search', queries: ['replacement'] } })
      },
    })
    expect(result.adaptive?.stopReason).toBe('failed')
    expect(result.passages.map(passage => passage.text)).toEqual(['question a b c loop evidence'])
  })

  it('reads only public allowed module content and requires an assessment before handing it on', async () => {
    let calls = 0
    const result = await researchOperation(scope, 'question', [], await corpus(), config, undefined, {
      moduleIds: ['loops'], modules: [{ id: 'loops', title: 'Loops', text: 'Public module content.' }],
      async assess(input) {
        if (++calls === 1) return assessment({ next: { type: 'module', moduleIds: ['loops'] } })
        expect(input.moduleContents).toEqual([{ id: 'loops', title: 'Loops', text: 'Public module content.' }])
        return assessment({ coverage: 'sufficient', supportingModuleIds: ['loops'] })
      },
    })
    expect(result.adaptive).toMatchObject({ route: 'agentic', stopReason: 'sufficient', toolCalls: 2 })
    expect(result.moduleContents).toEqual([{ id: 'loops', title: 'Loops', text: 'Public module content.' }])
    expect(result.passages).toEqual([])
  })

  it('times out a hung assessor, aborts it, and never starts another tool call', async () => {
    let signal: AbortSignal | undefined
    const result = await researchOperation(scope, 'question', [], await corpus(), config, undefined, {
      moduleIds: ['loops'], modules: [], limits: { milliseconds: 10 },
      async assess(input, active) { signal = active; return new Promise(() => {}) },
    })
    expect(result.adaptive).toMatchObject({ stopReason: 'timeout', toolCalls: 1, assessments: 1 })
    expect(signal?.aborted).toBe(true)
    expect(result.passages).toEqual([])
  })

  it('returns an immutable result when a timed-out local query eventually finishes', async () => {
    const store = await corpus()
    const finish = Promise.withResolvers<void>()
    let assessments = 0
    const result = await researchOperation(scope, 'question', [], { ...store, async search(...args) { await finish.promise; return store.search(...args) } }, config, undefined, {
      moduleIds: ['loops'], modules: [], limits: { milliseconds: 10 },
      async assess() { assessments++; return assessment() },
    })
    const snapshot = structuredClone(result)
    finish.resolve()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(result).toEqual(snapshot)
    expect(result.adaptive?.stopReason).toBe('timeout')
    expect(assessments).toBe(0)
  })

  it('preserves a safe failure trace without handing on a failed search result', async () => {
    const store = await corpus()
    const result = await researchOperation(scope, 'question', [], { ...store, async search() { throw new Error('No index') } }, config, undefined, {
      moduleIds: ['loops'], modules: [], async assess() { throw new Error('Must not assess') },
    })
    expect(result.adaptive).toMatchObject({ stopReason: 'failed', toolCalls: 1, assessments: 0 })
    expect(result.passages).toEqual([])
    expect(result.adaptive?.steps).toEqual([{ kind: 'search', round: 1, query: 'question', passageIds: [] }])
  })

  it('minimizes learning state and bounds excerpts while preserving data/instruction separation', async () => {
    const store = await corpus()
    await store.indexDocument({ id: 'large', courseId: 'python', title: 'Large', authors: [], access: { moduleId: 'loops', studentVisible: true } },
      [{ text: 'question '.repeat(1000), section: 'Text', page: 1 }])
    const withExtraFields = { ...store, async search(...args: Parameters<typeof store.search>) {
      return (await store.search(...args)).map(passage => ({ ...passage, rawDraft: 'SECRET' }))
    } }
    await researchOperation(scope, 'question '.repeat(500), [], withExtraFields, config, undefined, {
      moduleIds: ['loops'], modules: [{ id: 'locked', title: 'SECRET', text: 'SECRET' }],
      learning: [Object.assign({ moduleId: 'loops', unresolved: 2 }, { rawDraft: 'SECRET' }), { moduleId: 'locked', unresolved: 4 }],
      async assess(input) {
        expect(input.question.length).toBeLessThanOrEqual(1000)
        expect(input.passages.length).toBeGreaterThan(0)
        expect(input.passages.every(passage => passage.text.length <= 1500)).toBe(true)
        expect(input.learning).toEqual([{ moduleId: 'loops', unresolved: 2 }])
        expect(input.allowedModules).toEqual([])
        expect(JSON.stringify(input)).not.toContain('SECRET')
        return assessment()
      },
    })
  })
})
