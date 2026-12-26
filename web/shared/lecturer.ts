import type { Campus } from './campus'
import type { ErrorKind } from './error-kind'
import type { CourseProgress } from './course-progress'
import type { ExerciseCheck, ModuleMaterials, ModuleState } from './turn'

export interface CourseHistoryEntry {
  action: string
  actorEmail: string
  time: string
  previousThreshold?: number
  masteryThreshold?: number
}

export interface LecturerStudent {
  displayName: string
  studentNumber: string
  campus: Campus | null
  email: string
  enrolledAt: string
  // Derived from the student's stored mastery for this course (ADR 0013); never stored.
  progress: CourseProgress
  // Each listed module's state by module id, from the same standings as progress (Course insights).
  moduleStates: Record<string, ModuleState>
}

// The student an email belongs to, shown to the lecturer before they add them.
export interface FoundStudent {
  displayName: string
  studentNumber: string
  campus: Campus | null
  email: string
  enrolled: boolean
}

export type EnrollmentRequest =
  | { action: 'find' | 'add', courseId: string, email: string }
  | { action: 'remove', courseId: string, studentNumber: string }

export interface EnrollmentResponse {
  student: FoundStudent
}

export interface LecturerCourse {
  id: string
  title: string
  enrolledCount: number
  masteryThreshold: number
  history: CourseHistoryEntry[]
  // Every module the course lists, in course order.
  modules: { id: string, name: string }[]
  students: LecturerStudent[]
  // For Course insights: each listed module's Mistake records by error kind, in course order,
  // counted over the students above. Counts only: never a student, an observation or evidence.
  mistakeKinds: ModuleMistakeKinds[]
}

export interface ModuleMistakeKinds {
  moduleId: string
  total: number
  counts: Record<ErrorKind, number>
}

export interface LecturerResponse {
  courses: LecturerCourse[]
}

// Whether the Teacher can search a published Extra Materials file. Pending: not indexed yet, or
// the server stopped before it got there.
export interface ExtraMaterialStatus {
  url: string
  status: 'ready' | 'failed' | 'pending'
  // Why a failed file could not be indexed, in words for the lecturer.
  error: string | null
}

export interface ExtraMaterialStatuses {
  files: ExtraMaterialStatus[]
}

export interface CoursePreviewModule {
  id: string
  name: string
  part: string
  summary: string
  available: boolean
  materials: ModuleMaterials
  quiz: {
    id: string
    prompt: string
    choices: readonly [string, string, string, string]
    correctIndex: 0 | 1 | 2 | 3
    explanation: string
    // Feedback written for a choice, by choice index.
    choiceFeedback?: Partial<Record<0 | 1 | 2 | 3, string>>
    teacherOnly: true
  }[]
  exercises: {
    id: string
    title: string
    statement: string
    starterCode: string
    tests: readonly [ExerciseCheck, ExerciseCheck, ExerciseCheck]
  }[]
  hintLadder: { rungs: readonly [string, string, string], teacherOnly: true } | null
}

export interface CoursePreview {
  courseId: string
  title: string
  draft: boolean
  modules: CoursePreviewModule[]
}
