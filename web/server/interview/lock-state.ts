import type { InterviewState } from '../../shared/interview'

// The Interview lock of one student: the end of their Start window and whether an Interview of
// theirs is open. The window limits only the start, so an open Interview outlasts it.
export function interviewState({ startBy, open }: { startBy: string | null, open: boolean }, now: Date): InterviewState {
  if (open) return 'in_progress'
  if (startBy === null) return 'locked'
  return now.getTime() <= Date.parse(startBy) ? 'unlocked' : 'missed'
}
