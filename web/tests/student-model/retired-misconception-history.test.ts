import { describe, expect, it } from 'vitest'
import { createFakeAgents } from '../support/fake-agents'

import { pythonCourse, studyModule } from '../../server/course'
import { planProgress, planView } from '../../server/learning-plan'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import type { LearningPlanStore } from '../../server/storage/learning-plan-store'
import { briefFrom, patternFrom } from '../../server/storage/supabase-decision-log'
import { presentPlan, type LearningPlanRow } from '../../server/storage/supabase-learning-plan-store'
import { createMemoryEvidenceStore } from '../../server/student-model'
import { handleTurn } from '../support/memory-turn'

const student = '6f1b0c1e-4444-4444-8444-444444444444'
const loopsModule = studyModule(pythonCourse, 'loops')!

function retired(ref: string) {
  return { kind: 'misconception', ref }
}

// A learning plan row as the database holds it.
function row(steps: unknown[], overrides: Partial<LearningPlanRow> = {}): LearningPlanRow {
  return {
    module_id: 'loops',
    revision: 1,
    steps,
    current_step: 0,
    agreed_at: '2026-11-19T10:00:00Z',
    created_at: '2026-11-19T10:00:00Z',
    trigger: 'misconception',
    decision_turn_id: null,
    ...overrides,
  }
}

// A plan store over stored rows, read the way the Supabase store reads them.
function rowStore(seeded: LearningPlanRow[]): LearningPlanStore & { rows: LearningPlanRow[] } {
  const rows = [...seeded]
  return {
    rows,
    async latest(_studentId, moduleId) {
      const latest = rows.filter(item => item.module_id === moduleId).at(-1)
      return latest ? presentPlan(latest) : null
    },
    async append(_studentId, plan) {
      rows.push({
        module_id: plan.moduleId,
        revision: plan.revision,
        steps: plan.steps.map(step => ({ ...step })),
        current_step: plan.currentStep,
        agreed_at: plan.agreedAt,
        created_at: new Date().toISOString(),
        trigger: plan.trigger,
        decision_turn_id: plan.decisionTurnId,
      })
    },
  }
}

function turn(event: string, plans: LearningPlanStore, agents = createFakeAgents({
  proposal: null,
  plan: () => ({ type: 'propose_plan', steps: [{ kind: 'materials', ref: '' }, { kind: 'exercise', ref: 'say_hello' }] }),
})) {
  return handleTurn({ sessionStudentId: student, body: { event, moduleId: 'getting_started' } }, createMemoryConversationStore({ [student]: 'An' }), agents, {
    evidence: createMemoryEvidenceStore(),
    plans,
  })
}

// Records kept before the misconception library was retired (ADR 0015) stay readable.
describe('history kept before the misconception library was retired', () => {
  it('leaves a stored misconception step out, and counts the current step over the steps that remain', () => {
    const plan = presentPlan(row([retired('accumulator_reset_inside_loop'), { kind: 'exercise', ref: 'sum_of_a_list' }], { current_step: 1 }))

    expect(plan.steps).toEqual([{ kind: 'exercise', ref: 'sum_of_a_list' }])
    expect(plan.currentStep).toBe(0)
    expect(plan.trigger).toBe('misconception')
    expect(plan).not.toHaveProperty('allStepsRetired')
    expect(presentPlan(row([retired('accumulator_reset_inside_loop')]))).toMatchObject({ steps: [], allStepsRetired: true })
    expect(presentPlan(row([]))).not.toHaveProperty('allStepsRetired')
  })

  it('keeps each remaining step once, so the plan view never repeats a step id', () => {
    const plan = presentPlan(row([
      retired('accumulator_reset_inside_loop'),
      retired('sum_instead_of_loop'),
      { kind: 'review_mistakes', ref: '' },
      { kind: 'review_mistakes', ref: '' },
      { kind: 'exercise', ref: 'sum_of_a_list' },
    ], { current_step: 4 }))

    expect(plan.steps).toEqual([{ kind: 'review_mistakes', ref: '' }, { kind: 'exercise', ref: 'sum_of_a_list' }])
    expect(plan.currentStep).toBe(1)
    const view = planView(plan, loopsModule)
    expect(new Set(view.steps.map(step => step.id)).size).toBe(view.steps.length)
  })

  it('does not stand a retired step in for a review: a weak spot still asks for one', () => {
    const plan = presentPlan(row([retired('accumulator_reset_inside_loop'), { kind: 'exercise', ref: 'sum_of_a_list' }]))
    const records = { quizAnswers: [], submissions: [], activity: [], materialsSeconds: 0 }

    expect(planProgress(plan, { ...records, weakSpot: true }, 3).triggers).toContain('repeated_mistakes')
    expect(planProgress(plan, { ...records, weakSpot: false }, 3).done).toEqual([false])
  })

  it('still refuses a stored plan step of a kind that never existed', () => {
    expect(() => presentPlan(row([{ kind: 'guess', ref: '' }]))).toThrow('unexpected kind')
  })

  it('agrees to a stored plan with only the steps it still has, and without the retired trigger', async () => {
    const plans = rowStore([row([retired('missing_quotes'), retired('missing_quotes'), { kind: 'exercise', ref: 'say_hello' }], {
      module_id: 'getting_started',
      agreed_at: null,
    })])

    await turn('plan_start', plans)

    expect(plans.rows.at(-1)).toMatchObject({ revision: 2, steps: [{ kind: 'exercise', ref: 'say_hello' }], trigger: null })
    expect(plans.rows.at(-1)?.agreed_at).not.toBeNull()
  })

  it('replaces a fully retired plan only after a request', async () => {
    const plans = rowStore([row([retired('missing_quotes')], { module_id: 'getting_started', agreed_at: null })])

    await turn('plan_start', plans)
    expect(plans.rows).toHaveLength(1)

    expect((await turn('open', plans)).learningPlan).toBeNull()
    expect(plans.rows).toHaveLength(1)

    const state = await turn('plan_request', plans)
    expect(plans.rows.at(-1)).toMatchObject({ revision: 2, agreed_at: null, steps: [{ kind: 'materials', ref: '' }, { kind: 'exercise', ref: 'say_hello' }] })
    expect(state.learningPlan).toMatchObject({ revision: 2, agreed: false })
  })

  it('reads a decision\'s learning pattern snapshot that still lists misconception sightings', () => {
    const pattern = patternFrom({
      weakSpots: [],
      misconceptionSightings: [{ misconceptionId: 'missing_quotes', count: 2, lastSeen: '2026-11-19T10:00:00Z' }],
      recurringErrors: [{ kind: 'failed', count: 2 }],
      exerciseAttempts: [],
      hintRungs: [],
      materialsSeconds: [],
    })

    expect(pattern).toEqual({
      weakSpots: [],
      recurringErrors: [{ kind: 'failed', count: 2 }],
      exerciseAttempts: [],
      hintRungs: [],
      materialsSeconds: [],
    })
  })

  it('reads a decision\'s brief that still lists passage findings', () => {
    expect(briefFrom({
      findings: [{ id: 'passage:loops:passage:p1', record: 'passage:p1', moduleId: 'loops', text: 'A passage was found.' }],
      records: ['passage:p1'],
      passages: [{ passageId: 'p1', documentTitle: 'The Python Handbook', section: 'Lists', page: 14 }],
    })).toEqual({
      findings: [{ id: 'passage:loops:passage:p1', record: 'passage:p1', moduleId: 'loops', text: 'A passage was found.' }],
      records: ['passage:p1'],
    })
  })
})
