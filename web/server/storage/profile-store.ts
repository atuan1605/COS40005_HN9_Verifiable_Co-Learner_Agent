// A student's profile as the server stores it. The student number is not here:
// nothing on this store can change it, and the campus can only be chosen once. Email comes from the session, not the row.

import type { Campus } from '../../shared/campus'
import type { Department } from '../../shared/department'

export interface StoredProfile {
  displayName: string
  // Null for staff, who have a profile but no number.
  studentNumber: string | null
  campus: Campus | null
  // A lecturer's; empty for students and until the lecturer chooses one.
  department: Department | null
  picturePath: string | null
  // The student's consent for the Co-learner to receive draft code (ADR 0022).
  editorObservation: boolean
  // Whether the Teacher may check in unasked during a Quiet period. On by default.
  teacherCheckIns: boolean
}

export interface ProfileChange {
  displayName?: string
  picturePath?: string | null
  editorObservation?: boolean
  teacherCheckIns?: boolean
  department?: Department
}

export type CampusChoiceResult = 'chosen' | 'already-chosen'

export interface ProfileStore {
  read: (studentId: string) => Promise<StoredProfile>
  chooseCampus: (studentId: string, campus: Campus) => Promise<CampusChoiceResult>
  save: (studentId: string, change: ProfileChange) => Promise<StoredProfile>
}

export function createMemoryProfileStore(
  profiles: Readonly<Record<string, Omit<StoredProfile, 'editorObservation' | 'teacherCheckIns' | 'department'> & Partial<Pick<StoredProfile, 'editorObservation' | 'teacherCheckIns' | 'department'>>>>,
): ProfileStore {
  const stored = new Map(Object.entries(profiles).map(([id, profile]) => [
    id,
    { ...profile, department: profile.department ?? null, editorObservation: profile.editorObservation ?? false, teacherCheckIns: profile.teacherCheckIns ?? true },
  ]))
  return {
    async read(studentId) {
      const profile = stored.get(studentId)
      if (!profile) throw new Error('That student has no profile.')
      return { ...profile }
    },
    async chooseCampus(studentId, campus) {
      const profile = stored.get(studentId)
      if (!profile) throw new Error('That student has no profile.')
      if (profile.campus !== null) return 'already-chosen'
      profile.campus = campus
      return 'chosen'
    },
    async save(studentId, change) {
      const profile = stored.get(studentId)
      if (!profile) throw new Error('That student has no profile.')
      if (change.displayName !== undefined) profile.displayName = change.displayName
      if (change.picturePath !== undefined) profile.picturePath = change.picturePath
      if (change.editorObservation !== undefined) profile.editorObservation = change.editorObservation
      if (change.teacherCheckIns !== undefined) profile.teacherCheckIns = change.teacherCheckIns
      if (change.department !== undefined) profile.department = change.department
      return { ...profile }
    },
  }
}
