import type { MistakeAnalysis } from '../../shared/mistake-analysis'
import type { ModelTokenUsage } from '../language-model'
import type { MistakeAnalysisVerdict } from '../verify-shield'

export type MistakeAnalysisRun = {
  turnId: string
  studentId: string
  courseId: string
  moduleId: string
  evidenceRef: string
  startedAt: string
  modelMs: number
  verificationMs: number
  tokens: ModelTokenUsage
  outcome: 'ok' | 'timeout' | 'blocked'
  verdict: MistakeAnalysisVerdict['decision'] | null
  analysis: MistakeAnalysis | null
} & (
  | { source: 'submission' | 'run', exerciseId: string, questionId?: never }
  | { source: 'quiz_answer', exerciseId: null, questionId: string }
)

export interface MistakeAnalysisStore {
  // The adapter appends the run and its accepted mistake records atomically.
  record: (run: MistakeAnalysisRun, signal: AbortSignal) => Promise<void>
}
