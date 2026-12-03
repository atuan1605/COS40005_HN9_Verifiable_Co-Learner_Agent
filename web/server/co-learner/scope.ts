import type { Exercise } from '../course'

// Where a Co-learner operation stands: the student, their course, the module and
// the exercise the server bound for this turn. No model chooses any of it.
export interface CoLearnerScope {
  studentId: string
  courseId: string
  moduleId: string
  exercise: Exercise
}
