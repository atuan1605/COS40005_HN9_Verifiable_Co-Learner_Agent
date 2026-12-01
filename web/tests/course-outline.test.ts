import { describe, expect, it } from 'vitest'
import { courseOutline, pythonCourse } from '../server/course'

describe('course outline', () => {
  it('lists every part and module in order, with goals and how much each holds', () => {
    const outline = courseOutline(pythonCourse)

    expect(outline.title).toBe(pythonCourse.title)
    expect(outline.masteryPercent).toBe(Math.round(pythonCourse.masteryThreshold * 100))
    expect(outline.parts.map(part => part.name)).toEqual([...new Set(pythonCourse.modules.map(module => module.part))])
    expect(outline.parts.flatMap(part => part.modules.map(module => module.id))).toEqual(pythonCourse.modules.map(module => module.id))
    expect(outline.parts[0]?.modules[0]).toEqual({
      id: 'getting_started',
      number: 1,
      name: 'Getting Started with Programming and Python',
      summary: pythonCourse.modules[0]?.summary,
      available: true,
      exerciseCount: 3,
      quizCount: pythonCourse.modules[0]?.questionIds.length,
    })
  })

  it('gives away no answers, tests or solutions', () => {
    const text = JSON.stringify(courseOutline(pythonCourse))
    const first = pythonCourse.studyModules[0]!
    for (const question of first.quiz) expect(text).not.toContain(question.prompt)
    for (const exercise of first.exercises) {
      expect(text).not.toContain(exercise.referenceSolution)
    }
    expect(text).not.toMatch(/"(correctIndex|referenceSolution|tests|choices|explanation)"/)
  })
})
