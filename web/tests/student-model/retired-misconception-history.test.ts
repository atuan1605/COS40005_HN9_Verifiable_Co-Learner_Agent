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

// Records kept before the misconception library was retired (ADR 0015) stay readable.
describe('history kept before the misconception library was retired', () => {
  it('leaves a stored misconception step out, and counts the current step over the steps that remain', () => {
    const plan = presentPlan(row([retired('accumulator_reset_inside_loop'), { kind: 'exercise', ref: 'sum_of_a_list' }], { current_step: 1 }))

    expect(plan.steps).toEqual([{ kind: 'exercise', ref: 'sum_of_a_list' }])
    expect(plan.currentStep).toBe(0)
    expect(plan.trigger).toBe('misconception')
    expect(presentPlan(row([retired('accumulator_reset_inside_loop')])).steps).toEqual([])
  })

  it('keeps each remaining step once', () => {
    const plan = presentPlan(row([
      retired('accumulator_reset_inside_loop'),
      retired('sum_instead_of_loop'),
      { kind: 'review_mistakes', ref: '' },
      { kind: 'review_mistakes', ref: '' },
      { kind: 'exercise', ref: 'sum_of_a_list' },
    ], { current_step: 4 }))

    expect(plan.steps).toEqual([{ kind: 'review_mistakes', ref: '' }, { kind: 'exercise', ref: 'sum_of_a_list' }])
    expect(plan.currentStep).toBe(1)
  })

  it('still refuses a stored plan step of a kind that never existed', () => {
    expect(() => presentPlan(row([{ kind: 'guess', ref: '' }]))).toThrow('unexpected kind')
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
