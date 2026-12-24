import { describe, expect, it } from 'vitest'
import { createFakeAgents } from '../support/fake-agents'
import type { Move } from '../../server/agents'
import { defaultCourseId } from '../../server/course'
import { createMemoryPassageSearch, type PassageSearch } from '../../server/passage-search'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryDecisionLogStore } from '../../server/storage/decision-log'
import { createMemoryLearningPlanStore } from '../../server/storage/learning-plan-store'
import { handleTurn } from '../support/memory-turn'

const student = '6f1b0c1e-3333-4333-8333-333333333333'
// The in-memory search scores a passage by how many query words it holds.
const retrieval = { k: 5, threshold: 3, maxRewrites: 2, maxPassages: 3 }
const question = '/find What does the print statement do on the screen?'

async function corpus(): Promise<PassageSearch> {
  const search = createMemoryPassageSearch()
  await search.indexDocument({ id: '/extra-materials/think-python.pdf', courseId: defaultCourseId, title: 'Think Python', authors: [] }, [
    { text: 'A print statement displays a value on the screen. The print function writes its argument.', section: '1.3 The first program', page: 4 },
  ])
  return search
}

async function ask(text: string, plan: (passageId: string) => Move | null) {
  const search = await corpus()
  const [passage] = await search.search(defaultCourseId, 'print statement displays value screen', 1)
  const plans = createMemoryLearningPlanStore()
  const decisions = createMemoryDecisionLogStore()
  const team = createFakeAgents({
    proposal: { type: 'explain_concept', scope: 'getting_started' },
    text: 'Print shows a value.',
    plan: plan(passage!.id),
  })
  const state = await handleTurn({ sessionStudentId: student, body: { event: 'message', text } },
    createMemoryConversationStore({ [student]: 'An' }), team,
    { plans, decisions, passageSearch: search, retrieval })
  return { state, team, passage: passage!, decisions: await decisions.list() }
}

const readingPlan = (passageId: string): Move => ({
  type: 'propose_plan',
  steps: [{ kind: 'materials', ref: '', reading: { passageId } }],
})

describe('research findings from retrieved passages and reading steps in the plan', () => {
  it('leads a Find that found a passage in a module with no plan to a first plan', async () => {
    const { state, team } = await ask(question, () => ({ type: 'propose_plan', steps: [{ kind: 'materials', ref: '' }] }))
    expect(team.exchanges.some(exchange => exchange.phase === 'plan')).toBe(true)
    expect(state.learningPlan).toMatchObject({ moduleId: 'getting_started', revision: 1 })
  })

  it('gives the Teacher research findings naming the retrieved passage, and keeps the brief to records', async () => {
    const { team, passage, decisions } = await ask(question, readingPlan)
    const planned = team.exchanges.find(exchange => exchange.phase === 'plan')!
    expect(planned.context.researchFindings.findings).toContainEqual(expect.objectContaining({ record: `passage:${passage.id}`, moduleId: 'getting_started' }))
    expect(planned.context.learning.planningBrief!.findings).not.toContainEqual(expect.objectContaining({ record: `passage:${passage.id}` }))
    const brief = decisions.find(decision => decision.proposedMove === 'planning_brief')!.brief!
    expect(brief.records).not.toContain(`passage:${passage.id}`)
  })

  it('stores the research beside the first plan, a finding per passage with where it sits', async () => {
    const { passage, decisions } = await ask(question, readingPlan)
    const planned = decisions.find(decision => decision.proposedMove === 'propose_plan')!
    expect(planned.research).toEqual({
      findings: [{
        id: `passage:getting_started:passage:${passage.id}`,
        record: `passage:${passage.id}`,
        moduleId: 'getting_started',
        text: 'A concept question in Getting Started with Programming and Python was answered from §1.3 The first program of Think Python, p. 4.',
        documentTitle: 'Think Python',
        section: '1.3 The first program',
        page: 4,
      }],
    })
    expect(decisions.find(decision => decision.proposedMove === 'planning_brief')).not.toHaveProperty('research')
  })

  it('shows the reading suggestion on the materials step in the plan panel', async () => {
    const { state, passage } = await ask(question, readingPlan)
    expect(state.learningPlan!.steps[0]!.reading).toEqual({ passageId: passage.id, documentTitle: 'Think Python', section: '1.3 The first program', page: 4 })
  })

  it('keeps a reading and a reason that both rest on the research findings, not the brief', async () => {
    const { state, passage, decisions } = await ask(question, passageId => ({
      type: 'propose_plan',
      steps: [{
        kind: 'materials',
        ref: '',
        reading: { passageId },
        reason: { findingId: `passage:getting_started:passage:${passageId}`, text: 'The passage answers the question.' },
      }],
    }))
    const step = state.learningPlan!.steps[0]!
    expect(step.reading).toEqual({ passageId: passage.id, documentTitle: 'Think Python', section: '1.3 The first program', page: 4 })
    expect(step.reason).toBe('The passage answers the question.')
    const brief = decisions.find(decision => decision.proposedMove === 'planning_brief')!.brief!
    expect(brief.findings).not.toContainEqual(expect.objectContaining({ record: `passage:${passage.id}` }))
  })

  it('refuses a reading naming a passage outside the research findings, and keeps the step', async () => {
    const { state } = await ask(question, () => readingPlan('invented-passage'))
    expect(state.learningPlan!.steps).toHaveLength(1)
    expect(state.learningPlan!.steps[0]!.reading).toBeNull()
  })

  it('proposes no plan for an ordinary concept question, which searches nothing', async () => {
    const { state, team } = await ask(question.slice('/find '.length), readingPlan)
    expect(team.exchanges.some(exchange => exchange.phase === 'plan')).toBe(false)
    expect(state.learningPlan).toBeNull()
  })

  it('proposes no plan for a Find that hands on no passage, but still records the retrieval', async () => {
    const { state, team, decisions } = await ask('/find Explain the zen banner again please', readingPlan)
    expect(team.exchanges.some(exchange => exchange.phase === 'plan')).toBe(false)
    expect(state.learningPlan).toBeNull()
    expect(decisions.some(decision => decision.proposedMove === 'retrieve_passages')).toBe(true)
  })
})
