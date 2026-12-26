import type { Department } from '../../shared/department'
import type { CourseContact } from '../../shared/help'

export interface CourseContactStore {
  // Only the courses this student is enrolled in.
  forStudent: (studentId: string) => Promise<CourseContact[]>
}

export function createMemoryCourseContactStore(
  courses: readonly { id: string, title: string, ownerEmail: string | null, ownerName?: string, ownerDepartment?: Department, studentIds: readonly string[] }[],
): CourseContactStore {
  return {
    async forStudent(studentId) {
      return courses.filter(course => course.studentIds.includes(studentId))
        .map(({ id, title, ownerEmail, ownerName, ownerDepartment }) => ({
          courseId: id, title, lecturerName: ownerName ?? null, lecturerDepartment: ownerDepartment ?? null, lecturerEmail: ownerEmail,
        }))
    },
  }
}
