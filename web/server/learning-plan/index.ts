import type { PlanStep } from './types'

export * from './types'

// The module plans made before the Daily plan (ADR 0028). Nothing writes one any more; staff still
// read them.

// What naming a step needs to know about its module. The course's StudyModule satisfies it.
export interface PlanModule {
  quiz: readonly { id: string, prompt: string }[]
  exercises: readonly { id: string, title: string }[]
}

// A step's id within its plan. The module-level steps point at no content, so their kind is the
// whole id.
export function planStepKey(step: PlanStep): string {
  if (step.kind === 'materials' || step.kind === 'review_mistakes') return step.kind
  return `${step.kind}:${step.ref}`
}

// The step in the student's words, read from the module content; empty when the module no longer
// holds what it points at.
export function planStepTitle(step: PlanStep, module: PlanModule): string {
  if (step.kind === 'materials') return 'Read the module materials'
  if (step.kind === 'review_mistakes') return 'Review the mistakes still open in this module'
  if (step.kind === 'quiz') {
    const question = module.quiz.find(item => item.id === step.ref)
    return question ? `Answer the quiz question: ${question.prompt}` : ''
  }
  const exercise = module.exercises.find(item => item.id === step.ref)
  if (!exercise) return ''
  if (step.kind === 'approach') return `Write your approach in your own words: ${exercise.title}`
  if (step.kind === 'try') return `Try your approach: ${exercise.title}`
  return `Practise: ${exercise.title}`
}
