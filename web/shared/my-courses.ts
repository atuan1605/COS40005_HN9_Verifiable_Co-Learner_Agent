import type { CourseProgress } from './course-progress'
import type { CourseContact } from './help'

// One enrolled course on the student's My courses page.
export interface MyCourse extends Pick<CourseContact, 'courseId' | 'title' | 'lecturerName' | 'lecturerDepartment'> {
  // The same figure the student's roadmap shows.
  progress: CourseProgress
  // The module the student was last on; null when they have not started. Opening the workspace is
  // not starting: on the first exercise of the first module they also need evidence or a message.
  lastModule: { id: string, name: string } | null
  // The workspace serves one fixed course, so any other enrolled course cannot be opened yet.
  canOpen: boolean
}

// GET /api/my-courses. A lecturer or administrator is never a student, so their list is empty.
export interface MyCoursesResponse {
  courses: MyCourse[]
}
