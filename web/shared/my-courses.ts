import type { CourseProgress } from './course-progress'
import type { Department } from './department'

// One enrolled course on the student's My courses page.
export interface MyCourse {
  courseId: string
  title: string
  // Null when the course's lecturer has no account.
  lecturerName: string | null
  // Null when the lecturer has not chosen one.
  lecturerDepartment: Department | null
  // The same figure the student's roadmap shows.
  progress: CourseProgress
  // The module the student was last on; null when they have not started.
  lastModule: { id: string, name: string } | null
  // The workspace serves one fixed course, so any other enrolled course cannot be opened yet.
  canOpen: boolean
}

// GET /api/my-courses. A lecturer or administrator is never a student, so their list is empty.
export interface MyCoursesResponse {
  courses: MyCourse[]
}
