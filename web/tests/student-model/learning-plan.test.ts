import { describe, expect, it } from 'vitest'
import { planStepKey, planStepTitle, planView, type LearningPlan, type PlanModule } from '../../server/learning-plan'

const module: PlanModule = {
  materials: [{ kind: 'text' }],
  quiz: [{ id: 'running-total', prompt: 'Where should you set a running total to zero?' }],
  exercises: [{ id: 'sum_of_a_list', title: 'Sum of a list' }],
}

function plan(overrides: Partial<LearningPlan> = {}): LearningPlan {
  return {
    moduleId: 'loops',
    revision: 1,
    steps: [
      { kind: 'materials', ref: '' },
      { kind: 'exercise', ref: 'sum_of_a_list' },
    ],
    currentStep: 0,
    agreedAt: null,
    createdAt: '2026-11-19T09:00:00.000Z',
    trigger: null,
    decisionTurnId: null,
    ...overrides,
  }
}

describe('planStepTitle', () => {
  it('names the module materials without a ref', () => {
    expect(planStepTitle({ kind: 'materials', ref: '' }, module)).toBe('Read the module materials')
  })

  it('names a quiz question by its prompt', () => {
    expect(planStepTitle({ kind: 'quiz', ref: 'running-total' }, module))
      .toBe('Answer the quiz question: Where should you set a running total to zero?')
  })

  it('names an exercise by its title', () => {
    expect(planStepTitle({ kind: 'exercise', ref: 'sum_of_a_list' }, module)).toBe('Practise: Sum of a list')
  })

  it('names the review step for the module the student is on', () => {
    expect(planStepTitle({ kind: 'review_mistakes', ref: '' }, module))
      .toBe('Review the mistakes still open in this module')
  })

  it('has no words for a step that points at nothing', () => {
    expect(planStepTitle({ kind: 'quiz', ref: 'string-slicing' }, module)).toBe('')
  })
})

describe('planStepKey', () => {
  it('is the kind alone for the module-level steps, and kind and ref otherwise', () => {
    expect(planStepKey({ kind: 'materials', ref: '' })).toBe('materials')
    expect(planStepKey({ kind: 'review_mistakes', ref: '' })).toBe('review_mistakes')
    expect(planStepKey({ kind: 'exercise', ref: 'sum_of_a_list' })).toBe('exercise:sum_of_a_list')
  })
})

describe('planView', () => {
  it('shows the steps in order, the current one marked, and the plan unagreed', () => {
    expect(planView(plan({ currentStep: 1 }), module)).toEqual({
      moduleId: 'loops',
      revision: 1,
      agreed: false,
      steps: [
        { id: 'materials', title: 'Read the module materials', current: false, done: false, reason: null, reading: null },
        { id: 'exercise:sum_of_a_list', title: 'Practise: Sum of a list', current: true, done: false, reason: null, reading: null },
      ],
      currentStep: 1,
    })
  })

  it('marks an agreed plan as agreed', () => {
    expect(planView(plan({ agreedAt: '2026-11-19T10:00:00.000Z' }), module).agreed).toBe(true)
  })

  it('shows the review step first when the plan opens with it', () => {
    const viewed = planView(plan({
      steps: [{ kind: 'review_mistakes', ref: '' }, { kind: 'exercise', ref: 'sum_of_a_list' }],
    }), module)
    expect(viewed.steps[0]).toEqual({
      id: 'review_mistakes',
      title: 'Review the mistakes still open in this module',
      current: true,
      done: false,
      reason: null,
      reading: null,
    })
  })

  it('shows the sentence a step was kept for', () => {
    const viewed = planView(plan({
      steps: [{
        kind: 'exercise',
        ref: 'sum_of_a_list',
        reason: { findingId: 'mistake:loops:exercise:sum_of_a_list', text: 'Sum of a list was missed twice.' },
      }],
    }), module)
    expect(viewed.steps).toEqual([
      {
        id: 'exercise:sum_of_a_list',
        title: 'Practise: Sum of a list',
        current: true,
        done: false,
        reason: 'Sum of a list was missed twice.',
        reading: null,
      },
    ])
  })

  it('leaves out a step that no longer matches the module', () => {
    const viewed = planView(plan({
      steps: [
        { kind: 'exercise', ref: 'sum_of_a_list' },
        { kind: 'quiz', ref: 'string-slicing' },
      ],
    }), module)
    expect(viewed.steps.map(step => step.id)).toEqual(['exercise:sum_of_a_list'])
  })

  it('keeps the current mark on its own step when an earlier step is left out', () => {
    const viewed = planView(plan({
      steps: [
        { kind: 'quiz', ref: 'string-slicing' },
        { kind: 'exercise', ref: 'sum_of_a_list' },
      ],
      currentStep: 1,
    }), module)
    expect(viewed.steps).toEqual([
      { id: 'exercise:sum_of_a_list', title: 'Practise: Sum of a list', current: true, done: false, reason: null, reading: null },
    ])
  })
})
