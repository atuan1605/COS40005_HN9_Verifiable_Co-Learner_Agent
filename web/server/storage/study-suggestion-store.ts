// The study suggestions a student has dismissed, one row per student, course
// and step. A dismissal is not evidence: it is only the memory that this
// episode of the step was closed, and when. Students never read or write it directly.
export interface StudySuggestionDismissals {
  // The activity row each dismissed step was last dismissed at, by step identity.
  anchors: ReadonlyMap<string, number>
  // When the student last dismissed any step, or null when they never have.
  lastAt: Date | null
}

export interface StudySuggestionStore {
  dismissed: (studentId: string) => Promise<StudySuggestionDismissals>
  // Remembers that the step was dismissed at this activity row, at this time. A later
  // dismissal of the same step replaces the earlier one.
  dismiss: (studentId: string, identity: string, anchor: number, at: Date) => Promise<void>
}

export function createMemoryStudySuggestionStore(): StudySuggestionStore {
  const byStudent = new Map<string, Map<string, { anchor: number, at: Date }>>()
  return {
    async dismissed(studentId) {
      const steps = [...byStudent.get(studentId) ?? []]
      const times = steps.map(([, step]) => step.at.getTime())
      return {
        anchors: new Map(steps.map(([identity, step]) => [identity, step.anchor])),
        lastAt: times.length > 0 ? new Date(Math.max(...times)) : null,
      }
    },
    async dismiss(studentId, identity, anchor, at) {
      const steps = byStudent.get(studentId) ?? new Map<string, { anchor: number, at: Date }>()
      steps.set(identity, { anchor, at })
      byStudent.set(studentId, steps)
    },
  }
}
