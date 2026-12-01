import type { MistakeAnalysis } from '../../shared/mistake-analysis'
import type { ModelTokenUsage } from '../language-model'
import type { MistakeAnalysisVerdict } from '../verify-shield'

export type MistakeAnalysisTarget =
  | { source: 'submission' | 'run', exerciseId: string, questionId?: never }
  | { source: 'quiz_answer', exerciseId: null, questionId: string }
  | { source: 'student_message', exerciseId: string, questionId?: never, evidenceAt: string }

export type MistakeAnalysisRun = MistakeAnalysisTarget & {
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
  // The model's output as it came back, before the VerifyShield screened it; null on a timeout or
  // when the provider returned nothing. Staff read it on the run logs.
  rawOutput: string | null
}

export interface CheckedChatAnalysis {
  evidenceRef: string
  moduleId: string
  exerciseId: string
  time: string
  checkedAt: string
  analysis: MistakeAnalysis
}

export interface MistakeAnalysisStore {
  // The adapter appends the run and its accepted mistake records atomically.
  record: (run: MistakeAnalysisRun, signal: AbortSignal) => Promise<void>
  checkedChat?: (studentId: string, courseId: string, signal: AbortSignal) => Promise<CheckedChatAnalysis[]>
}

export async function readCheckedChat(store: MistakeAnalysisStore | undefined, studentId: string, courseId: string): Promise<CheckedChatAnalysis[]> {
  try {
    return await store?.checkedChat?.(studentId, courseId, AbortSignal.timeout(1_000)) ?? []
  }
  catch {
    return []
  }
}
