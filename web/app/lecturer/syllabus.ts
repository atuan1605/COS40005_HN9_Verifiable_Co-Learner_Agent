import type { CourseDescription } from '#shared/turn'

// The Course editor's Syllabus fields as text, and the course description they stand for.

export type EditableDescription = { -readonly [Key in keyof CourseDescription]: CourseDescription[Key] extends readonly string[] ? string[] : CourseDescription[Key] }

export interface DescriptionText {
  learn: string
  audience: string
  languages: string
  expectedHours: string
}

export function descriptionText(description: CourseDescription | undefined): DescriptionText {
  return {
    learn: description?.learn.join('\n') ?? '',
    audience: description?.audience.join('\n') ?? '',
    languages: description?.languages.join('\n') ?? '',
    expectedHours: description?.expectedHours ? String(description.expectedHours) : '',
  }
}

const lines = (text: string) => text.split('\n').map(line => line.trim()).filter(line => line !== '')

// Undefined when every field is empty: the course then has no description. Hours not given read as 0,
// which the server refuses, so a half-filled Syllabus cannot be saved.
export function descriptionFrom(text: DescriptionText): EditableDescription | undefined {
  const description = {
    learn: lines(text.learn),
    audience: lines(text.audience),
    languages: lines(text.languages),
    expectedHours: Number(text.expectedHours) || 0,
  }
  const empty = !description.learn.length && !description.audience.length && !description.languages.length && !description.expectedHours
  return empty ? undefined : description
}
