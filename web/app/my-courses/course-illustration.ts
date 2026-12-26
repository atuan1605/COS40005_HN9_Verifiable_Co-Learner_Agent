// Pictures are matched to a course by its id and are not part of the course spec.
// Their credits are in course-specs/LICENSE.md.
const illustrations = new Map([
  ['intro_python', '/course-illustrations/intro-python.webp'],
])

// Null when the course has none: the card then draws its neutral default.
export function courseIllustration(courseId: string): string | null {
  return illustrations.get(courseId) ?? null
}
