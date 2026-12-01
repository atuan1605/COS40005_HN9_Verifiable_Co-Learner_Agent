import type { MistakeAnalysis } from '../../shared/mistake-analysis'
import type { ModelTokenUsage } from '../language-model'
import type { MistakeAnalysisVerdict } from '../verify-shield'

export interface MistakeAnalysisRun {
  turnId: string
  studentId: string
  courseId: string
  moduleId: string
  exerciseId: string | null
  questionId?: string
  source: 'submission' | 'run' | 'quiz_answer'
  evidenceRef: string
  startedAt: string
  modelMs: number
  verificationMs: number
  tokens: ModelTokenUsage
  outcome: 'ok' | 'timeout' | 'blocked'
  verdict: MistakeAnalysisVerdict['decision'] | null
  analysis: MistakeAnalysis | null
}

export interface MistakeAnalysisStore {
  // The adapter appends the run and its accepted mistake records atomically.
  record: (run: MistakeAnalysisRun, signal: AbortSignal) => Promise<void>
}
