// `approach` was the student writing their approach to an exercise in plain words; `try` was running
// or submitting code on that exercise afterwards. `review_mistakes` reviewed the module's mistakes.
export type PlanStepKind = 'materials' | 'quiz' | 'exercise' | 'approach' | 'try' | 'review_mistakes'

export interface PlanStep {
  kind: PlanStepKind
  // The quiz question or exercise id; empty for the materials and review steps.
  ref: string
}

// One revision of a module plan, as stored.
export interface LearningPlan {
  moduleId: string
  revision: number
  steps: readonly PlanStep[]
  currentStep: number
  // ISO time the student pressed Start, or null when the plan was only proposed.
  agreedAt: string | null
  createdAt: string
  // What brought this revision about, comma-separated; null for a first proposal.
  trigger: string | null
}
