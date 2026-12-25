import type { DailyPlanStepKind, DailyPlanStepView } from '../../shared/turn'

// The Daily plan (ADR 0028): up to three items to do today, in course order, across the modules a
// student has unlocked. This component lists the items that may be picked, says which are done from
// the student's verified records, and names them in words. It reads nothing and writes nothing.

export const dailyPlanStepLimit = 3

// Enough time on the materials for reading them to count.
export const materialsSecondsNeeded = 60

// Why the Teacher picked an item, grounded in one finding.
export interface DailyPlanReason {
  findingId: string
  // One short sentence the student reads beside the item.
  text: string
}

export interface DailyPlanStep {
  moduleId: string
  kind: DailyPlanStepKind
  // The quiz question or exercise id; empty for the materials and review steps.
  ref: string
  reason?: DailyPlanReason
}

export interface DailyPlan {
  // The Vietnam date, YYYY-MM-DD.
  day: string
  steps: readonly DailyPlanStep[]
  // Whether the Teacher chose the steps or the server took the next items in order.
  source: 'teacher' | 'fallback'
  // The turn whose decision-log entries ruled on the plan; null when no model was asked.
  decisionTurnId: string | null
  createdAt: string
}

// What the plan needs to know about a module. The course's StudyModule satisfies it.
export interface PlanModule {
  id: string
  materials: readonly unknown[]
  quiz: readonly { id: string, prompt: string }[]
  exercises: readonly { id: string, title: string }[]
}

// The student's verified records and what the learning pattern reads from them.
export interface DailyPlanRecords {
  quizAnswers: readonly { moduleId: string, questionId: string, correct: boolean, retry?: { correct: boolean } }[]
  submissions: readonly { moduleId: string, exerciseId: string, outcome: 'passed' | 'failed' | 'refused' }[]
  materialsSeconds: readonly { moduleId: string, seconds: number }[]
  weakSpots: readonly { moduleId: string }[]
}

export function dailyPlanStepId({ moduleId, kind, ref }: Pick<DailyPlanStep, 'moduleId' | 'kind' | 'ref'>): string {
  return `${moduleId}:${kind}:${ref}`
}

export function dailyPlanStepDone(step: DailyPlanStep, records: DailyPlanRecords): boolean {
  const inModule = (row: { moduleId: string }) => row.moduleId === step.moduleId
  if (step.kind === 'materials') return records.materialsSeconds.some(row => inModule(row) && row.seconds >= materialsSecondsNeeded)
  if (step.kind === 'review_mistakes') return !records.weakSpots.some(inModule)
  // A right retry answers the question, as a right first answer does.
  if (step.kind === 'quiz') return records.quizAnswers.some(row => inModule(row) && row.questionId === step.ref && (row.correct || row.retry?.correct))
  return records.submissions.some(row => inModule(row) && row.exerciseId === step.ref && row.outcome === 'passed')
}

// Every unfinished item of these modules, in course order: a review where the module is a weak
// spot, then its materials, its quiz questions and its exercises.
export function dailyPlanCandidates(modules: readonly PlanModule[], records: DailyPlanRecords): DailyPlanStep[] {
  return modules.flatMap((module) => {
    const step = (kind: DailyPlanStepKind, ref = ''): DailyPlanStep => ({ moduleId: module.id, kind, ref })
    return [
      step('review_mistakes'),
      ...(module.materials.length > 0 ? [step('materials')] : []),
      ...module.quiz.map(question => step('quiz', question.id)),
      ...module.exercises.map(exercise => step('exercise', exercise.id)),
    ].filter(item => !dailyPlanStepDone(item, records))
  })
}

// The step in the student's words; empty when the module no longer holds what it points at.
export function dailyPlanStepTitle(step: Pick<DailyPlanStep, 'kind' | 'ref'>, module: PlanModule): string {
  if (step.kind === 'materials') return module.materials.length > 0 ? 'Read the module materials' : ''
  if (step.kind === 'review_mistakes') return 'Review the mistakes still open in this module'
  if (step.kind === 'quiz') {
    const question = module.quiz.find(item => item.id === step.ref)
    return question ? `Answer the quiz question: ${question.prompt}` : ''
  }
  const exercise = module.exercises.find(item => item.id === step.ref)
  return exercise ? `Practise: ${exercise.title}` : ''
}

// The plan as the student sees it. A step whose module or item the course no longer has is left out.
export function dailyPlanStepViews(
  steps: readonly DailyPlanStep[],
  modules: readonly (PlanModule & { name: string })[],
  records: DailyPlanRecords,
): DailyPlanStepView[] {
  return steps.flatMap((step) => {
    const module = modules.find(item => item.id === step.moduleId)
    const title = module ? dailyPlanStepTitle(step, module) : ''
    if (!module || !title) return []
    return [{
      id: dailyPlanStepId(step),
      kind: step.kind,
      ref: step.ref,
      moduleId: module.id,
      moduleName: module.name,
      title,
      done: dailyPlanStepDone(step, records),
      reason: step.reason?.text ?? null,
    }]
  })
}
