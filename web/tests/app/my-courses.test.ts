import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { courseIllustration } from '../../app/my-courses/course-illustration'
import { defaultCourseId } from '../../server/course/course'

describe('course illustration', () => {
  it('gives the Python course a picture stored in the repository', () => {
    const source = courseIllustration(defaultCourseId)
    expect(source).toBe('/course-illustrations/intro-python.webp')
    expect(existsSync(new URL(`../../public${source}`, import.meta.url))).toBe(true)
  })

  it('leaves a course without one to the neutral default', () => {
    expect(courseIllustration('data_structures')).toBeNull()
    expect(courseIllustration('constructor')).toBeNull()
  })
})
