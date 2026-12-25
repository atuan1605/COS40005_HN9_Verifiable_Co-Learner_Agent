import { planStepKey, type LearningPlan, type PlanStep, type PlanStepKind } from '../learning-plan'

// The stored module plans from before the Daily plan (ADR 0028), read for the staff review only.

export const learningPlanColumns = 'module_id, revision, steps, current_step, agreed_at, created_at, trigger'

const kinds: readonly PlanStepKind[] = ['materials', 'quiz', 'exercise', 'approach', 'try', 'review_mistakes']

export interface LearningPlanRow {
  module_id: string
  revision: number
  steps: unknown
  current_step: number
  agreed_at: string | null
  created_at: string
  trigger: string | null
}

export function presentPlan(row: LearningPlanRow): LearningPlan {
  const stored = stepsFrom(row.steps)
  const { steps, currentStep } = currentSteps(stored, Number(row.current_step))
  return {
    moduleId: row.module_id,
    revision: Number(row.revision),
    steps,
    currentStep,
    agreedAt: row.agreed_at,
    createdAt: row.created_at,
    trigger: row.trigger,
  }
}

// A step kept before the misconception library was retired (ADR 0015). It
// pointed at content that no longer exists, so it is left out when the plan is
// read rather than standing in for a review the plan never made.
const retiredKind = 'misconception'

// The steps a stored plan still has, each once, and the current step counted
// over them: the steps before it that are left out no longer count.
function currentSteps(stored: readonly (PlanStep | null)[], currentStep: number): { steps: PlanStep[], currentStep: number } {
  const steps: PlanStep[] = []
  const seen = new Set<string>()
  let current = 0
  stored.forEach((step, index) => {
    if (!step || seen.has(planStepKey(step))) return
    seen.add(planStepKey(step))
    steps.push(step)
    if (index < currentStep) current += 1
  })
  return { steps, currentStep: current }
}

// A retired step reads as null, for currentSteps to leave out.
function stepsFrom(value: unknown): (PlanStep | null)[] {
  if (!Array.isArray(value)) throw new Error('A learning plan row has steps that are not a list.')
  return value.map((item) => {
    if (typeof item !== 'object' || item === null) throw new Error('A learning plan row has a step that is not a record.')
    if (!('ref' in item) || typeof item.ref !== 'string') {
      throw new Error('A learning plan row has a step without its ref.')
    }
    if ('kind' in item && item.kind === retiredKind) return null
    if (!('kind' in item) || typeof item.kind !== 'string' || !kinds.includes(item.kind as PlanStepKind)) {
      throw new Error('A learning plan row has a step with an unexpected kind.')
    }
    return { kind: item.kind as PlanStepKind, ref: item.ref }
  })
}
