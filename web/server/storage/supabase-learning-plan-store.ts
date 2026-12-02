import { createClient } from '@supabase/supabase-js'
import { planStepKey, type LearningPlan, type PlanStep, type PlanStepKind } from '../learning-plan'
import type { LearningPlanStore } from './learning-plan-store'

export const learningPlanColumns = 'module_id, revision, steps, current_step, agreed_at, created_at, trigger, decision_turn_id'

const studentIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const kinds: readonly PlanStepKind[] = ['materials', 'quiz', 'exercise', 'approach', 'try', 'review_mistakes']

// Scoped to one course: it reads and writes only that course's rows.
export function createSupabaseLearningPlanStore(options: {
  url: string
  secretKey: string
  courseId: string
}): LearningPlanStore {
  const supabase = createClient(options.url, options.secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  return {
    async latest(studentId, moduleId) {
      if (!studentIdPattern.test(studentId)) return null
      const result = await supabase
        .from('learning_plans')
        .select(learningPlanColumns)
        .eq('course_id', options.courseId)
        .eq('student_id', studentId)
        .eq('module_id', moduleId)
        .order('revision', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (result.error) throw new Error(result.error.message)
      return result.data ? presentPlan(result.data) : null
    },
    async append(studentId, plan) {
      const result = await supabase.from('learning_plans').insert({
        student_id: studentId,
        course_id: options.courseId,
        module_id: plan.moduleId,
        revision: plan.revision,
        steps: plan.steps.map(step => ({
          kind: step.kind,
          ref: step.ref,
          ...(step.reason ? { reason: { findingId: step.reason.findingId, text: step.reason.text } } : {}),
          ...(step.reading ? { reading: { ...step.reading } } : {}),
        })),
        current_step: plan.currentStep,
        agreed_at: plan.agreedAt,
        trigger: plan.trigger,
        decision_turn_id: plan.decisionTurnId,
      })
      if (result.error) throw new Error(result.error.message)
    },
  }
}

export interface LearningPlanRow {
  module_id: string
  revision: number
  steps: unknown
  current_step: number
  agreed_at: string | null
  created_at: string
  trigger: string | null
  decision_turn_id: string | null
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
    decisionTurnId: row.decision_turn_id,
    ...(stored.length > 0 && steps.length === 0 ? { allStepsRetired: true as const } : {}),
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
    const step: PlanStep = { kind: item.kind as PlanStepKind, ref: item.ref }
    if ('reason' in item && item.reason !== null && item.reason !== undefined) {
      const reason = item.reason
      if (
        typeof reason !== 'object'
        || !('findingId' in reason) || typeof reason.findingId !== 'string'
        || !('text' in reason) || typeof reason.text !== 'string'
      ) {
        throw new Error('A learning plan row has a step with an unexpected reason.')
      }
      step.reason = { findingId: reason.findingId, text: reason.text }
    }
    if ('reading' in item && item.reading !== null && item.reading !== undefined) {
      const reading = item.reading as Record<string, unknown>
      if (typeof reading !== 'object' || typeof reading.passageId !== 'string') {
        throw new Error('A learning plan row has a step with an unexpected reading.')
      }
      step.reading = {
        passageId: reading.passageId,
        ...(typeof reading.documentTitle === 'string' ? { documentTitle: reading.documentTitle } : {}),
        ...(typeof reading.section === 'string' ? { section: reading.section } : {}),
        ...(typeof reading.page === 'number' || reading.page === null ? { page: reading.page as number | null } : {}),
      }
    }
    return step
  })
}
