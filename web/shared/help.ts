import type { Department } from './department'

export interface CourseContact {
  courseId: string
  title: string
  // Null when the course's owner has no account.
  lecturerName: string | null
  // Null when the lecturer has not chosen one.
  lecturerDepartment: Department | null
  // Null when the course has no owner on record.
  lecturerEmail: string | null
}

export interface HelpResponse {
  // A lecturer or administrator is never a student, so their courses list is always empty.
  staff: boolean
  courses: CourseContact[]
  // Null when the deployment names no system owner.
  ownerEmail: string | null
}
