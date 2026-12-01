import type { TeacherRunLogEntry } from '#shared/teacher-run-log'

type Run = Pick<TeacherRunLogEntry, 'outcome' | 'verdict'>

// A Teacher run's outcome as the administrator reads it.
export function teacherRunStatusText(run: Run): string {
  if (run.outcome === 'failed') return 'Failed: the model call failed or returned no words'
  if (run.outcome === 'step_cap') return 'Step cap: no move proposed'
  if (run.outcome === 'quiet') {
    return run.verdict === 'block' ? 'Blocked by the VerifyShield' : 'Quiet: no move proposed'
  }
  return run.verdict === 'downgrade' ? 'Replied, downgraded by the VerifyShield' : 'Replied'
}

export function teacherRunFailed(run: Run): boolean {
  return run.outcome === 'failed' || run.outcome === 'step_cap'
}

export function teacherPhaseText(phase: TeacherRunLogEntry['phase']): string {
  return phase === 'plan' ? 'Plan' : 'Turn'
}
