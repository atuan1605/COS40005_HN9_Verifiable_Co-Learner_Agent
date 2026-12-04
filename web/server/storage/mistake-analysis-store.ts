import type { ErrorKind } from '../../shared/error-kind'
import type { MistakeAnalysis } from '../../shared/mistake-analysis'
import type { ModelTokenUsage } from '../language-model'
import type { MistakeAnalysisVerdict } from '../verify-shield'

export const mistakeRecordSources = ['submission', 'run', 'quiz_answer', 'student_message', 'snapshot'] as const
export type MistakeRecordSource = (typeof mistakeRecordSources)[number]

// One accepted Mistake record of a student in a course, reduced to what Recurring mistakes group.
export interface MistakeRecordRow {
  id: string
  studentId: string
  courseId: string
  source: MistakeRecordSource
  moduleId: string
  exerciseId: string | null
  questionId: string | null
  // The Submission, activity event or message this record describes. The time seen is that
  // evidence's time when the other records still have it, and recordedAt otherwise.
  evidenceRef: string
  errorKind: ErrorKind
  recordedAt: string
}

export type MistakeAnalysisTarget =
  | { source: 'submission' | 'run' | 'snapshot', exerciseId: string, questionId?: never }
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
  // 'duplicate' when the unique key (student, course, source, evidence) already holds a run.
  record: (run: MistakeAnalysisRun, signal: AbortSignal) => Promise<void | 'duplicate'>
  checkedChat?: (studentId: string, courseId: string, signal: AbortSignal) => Promise<CheckedChatAnalysis[]>
  // The student's Mistake records in the course. Absent when the store has nothing to read.
  mistakeRecords?: (studentId: string, courseId: string, signal: AbortSignal) => Promise<MistakeRecordRow[]>
  // The run already stored for one piece of evidence, with its accepted analysis or null, or null
  // when none is stored yet. The turn polls it while a queued Submission is pending (ADR 0025).
  runFor?: (studentId: string, courseId: string, source: MistakeRecordSource, evidenceRef: string, signal: AbortSignal) => Promise<{ analysis: MistakeAnalysis | null } | null>
}

export async function readCheckedChat(store: MistakeAnalysisStore | undefined, studentId: string, courseId: string): Promise<CheckedChatAnalysis[]> {
  try {
    return await store?.checkedChat?.(studentId, courseId, AbortSignal.timeout(1_000)) ?? []
  }
  catch {
    return []
  }
}
