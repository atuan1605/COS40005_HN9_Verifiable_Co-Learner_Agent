import { moduleName } from '../course'
import type { CourseStore } from '../storage/course-store'

// Reads each course once and names a module of it; the module's id when the course no longer lists it.
export async function moduleNamer(courseIds: readonly string[], courses: CourseStore): Promise<(courseId: string, moduleId: string) => string> {
  const studied = await Promise.all([...new Set(courseIds)].map(id => courses.course(id)))
  return (courseId, moduleId) => moduleName(studied.find(course => course.id === courseId), moduleId)
}
