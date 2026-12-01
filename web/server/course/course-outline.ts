import type { CourseOutline, CourseOutlineModule } from '../../shared/course-outline'
import type { Course } from './course'

// Reads only module names, summaries and counts from the course, never its content.
export function courseOutline(course: Course): CourseOutline {
  const parts: { name: string, modules: CourseOutlineModule[] }[] = []
  for (const module of course.modules) {
    let part = parts.at(-1)
    if (!part || part.name !== module.part) {
      part = { name: module.part, modules: [] }
      parts.push(part)
    }
    part.modules.push({
      id: module.id,
      number: module.number,
      name: module.name,
      summary: module.summary,
      available: module.available,
      exerciseCount: module.exerciseIds.length,
      quizCount: module.questionIds.length,
    })
  }
  return { title: course.title, masteryPercent: Math.round(course.masteryThreshold * 100), parts }
}
