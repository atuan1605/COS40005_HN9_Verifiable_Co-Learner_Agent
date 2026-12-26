import type { ReviewCoLearnerRun } from '#shared/staff-review'

type Run = Pick<ReviewCoLearnerRun, 'outcome' | 'verdict'>

// A run's outcome as staff read it. A timeout or a block never reached the student: the Teacher
// answered from the failed tests and the lecturer's feedback alone. A block with no verdict is an
// answer that failed the analysis's shape before the VerifyShield ruled on it.
export function runStatusText(run: Run): string {
  if (run.outcome === 'timeout') return 'Timed out: the Teacher agent answered without it'
  if (run.outcome === 'blocked') {
    return run.verdict === 'block'
      ? 'Blocked by the VerifyShield: the Teacher agent answered without it'
      : 'Blocked as unusable: the Teacher agent answered without it'
  }
  return run.verdict === 'trim' ? 'Checked, trimmed by the VerifyShield' : 'Checked'
}

export function runFailed(run: Run): boolean {
  return run.outcome !== 'ok'
}

const sources: Record<ReviewCoLearnerRun['source'], string> = {
  submission: 'Submission',
  run: 'Run',
  quiz_answer: 'Quiz answer',
  student_message: 'Chat message',
  snapshot: 'Editor snapshot',
}

export function runSourceText(source: ReviewCoLearnerRun['source']): string {
  return sources[source]
}

// A token count the provider did not report is shown as a dash, never as zero.
export function tokensText(tokens: ReviewCoLearnerRun['tokens']): string {
  const count = (value: number | null) => value === null ? '–' : value.toLocaleString('en')
  return `${count(tokens.input)} in · ${count(tokens.output)} out`
}
