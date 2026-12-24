import type { PracticeTestResult } from '../../shared/turn'
import { RequestError } from '../request-error'

// A submission kept after the sandbox has checked it: the code, each test and the
// outcome. The owning student can read it. Any other student is refused. The
// findings column a row from before ADR 0015 still holds is no longer read.

export type SubmissionOutcome = 'passed' | 'failed' | 'refused'

export interface NewSubmission {
  submissionAttemptId?: string
  studentId: string
  moduleId: string
  exerciseId: string
  code: string
  results: readonly PracticeTestResult[]
  outcome: SubmissionOutcome
  message: string | null
}

export interface StoredSubmission {
  id: string
  studentId: string
  moduleId: string
  exerciseId: string
  code: string
  results: PracticeTestResult[]
  outcome: SubmissionOutcome
  message: string | null
  // When the row was stored (the database clock on insert); the learning
  // pattern reads it as the mistake's time.
  createdAt: string
}

export class SubmissionRefusedError extends RequestError {
  readonly statusCode = 403

  constructor() {
    super('That submission is not yours.')
    this.name = 'SubmissionRefusedError'
  }
}

export class SubmissionNotFoundError extends RequestError {
  readonly statusCode = 404

  constructor() {
    super('That submission does not exist.')
    this.name = 'SubmissionNotFoundError'
  }
}

export interface SubmissionStore {
  record: (submission: NewSubmission) => Promise<StoredSubmission>
  forStudent: (studentId: string) => Promise<StoredSubmission[]>
  read: (readerId: string, submissionId: string) => Promise<StoredSubmission>
}

export function createMemorySubmissionStore(): SubmissionStore {
  const rows: StoredSubmission[] = []
  const attempts = new Map<string, StoredSubmission>()

  return {
    async record(submission) {
      const key = submission.submissionAttemptId && JSON.stringify([
        submission.studentId, submission.moduleId, submission.exerciseId, submission.submissionAttemptId,
      ])
      const previous = key ? attempts.get(key) : undefined
      if (previous) return copySubmission(previous)
      const row: StoredSubmission = {
        id: crypto.randomUUID(),
        studentId: submission.studentId,
        moduleId: submission.moduleId,
        exerciseId: submission.exerciseId,
        code: submission.code,
        results: submission.results.map(result => ({ ...result })),
        outcome: submission.outcome,
        message: submission.message,
        createdAt: new Date().toISOString(),
      }
      rows.push(row)
      if (key) attempts.set(key, row)
      return copySubmission(row)
    },
    async forStudent(studentId) {
      return rows.filter(row => row.studentId === studentId).map(copySubmission)
    },
    async read(readerId, submissionId) {
      return copySubmission(owned(rows.find(row => row.id === submissionId), readerId))
    },
  }
}

function owned(row: StoredSubmission | undefined, readerId: string): StoredSubmission {
  if (!row) throw new SubmissionNotFoundError()
  if (row.studentId !== readerId) throw new SubmissionRefusedError()
  return row
}

function copySubmission(row: StoredSubmission): StoredSubmission {
  return {
    ...row,
    results: row.results.map(result => ({ ...result })),
  }
}
