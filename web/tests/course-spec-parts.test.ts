import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { courseFromSpec, parseCourseSpec } from '../server/course'

// The draft a lecturer imports on /lecturer to preview parts 1 to 3 of the refreshed course. The
// committed JSON is the artifact; the database draft is only a copy imported for the preview.
const json = readFileSync(new URL('../course-specs/intro-python-parts-1-3.json', import.meta.url), 'utf8')
const sourceRecord = readFileSync(new URL('../course-specs/intro-python-parts-1-3.md', import.meta.url), 'utf8')
const spec = parseCourseSpec(json)
const course = courseFromSpec(spec)

// The sandbox executes the student code and compares str(eval(expression)) with the expectation, so
// the reference solutions are checked the same way when a local Python is available.
const python = ['python', 'python3'].find(command => spawnSync(command, ['-c', 'print(1)'], { encoding: 'utf8' }).status === 0)

const contentOf = (module: (typeof spec.modules)[number]) => {
  if (!module.content) throw new Error(`${module.id} has no content`)
  return module.content
}

describe('the parts 1 to 3 draft course spec', () => {
  it('parses into the introductory Python course with every module available', () => {
    expect(spec.courseId).toBe('intro_python')
    expect(spec.masteryThreshold).toBe(0.9)
    expect(course.modules.map(module => module.available)).toEqual(course.modules.map(() => true))
    expect(course.studyModules.map(module => module.id)).toEqual(course.modules.map(module => module.id))
  })

  it('walks the three parts in order without splitting one', () => {
    expect(spec.parts).toEqual(['Getting started', 'Control flow', 'Functions and data'])
    const partIndexes = course.modules.map(module => spec.parts.indexOf(module.part))
    expect(partIndexes.every(index => index !== -1)).toBe(true)
    expect(partIndexes).toEqual([...partIndexes].sort((left, right) => left - right))
    expect(new Set(course.modules.map(module => module.part))).toEqual(new Set(spec.parts))
    expect(course.modules.every((module, index) => module.number === index + 1)).toBe(true)
  })

  it('gives every module materials, a quiz, exercises, tests and hints', () => {
    for (const module of spec.modules) {
      const content = contentOf(module)
      expect(content.materials.length, module.id).toBeGreaterThanOrEqual(4)
      expect(content.materials.some(block => block.type === 'text'), module.id).toBe(true)
      expect(content.materials.some(block => block.type === 'code'), module.id).toBe(true)
      expect(content.quiz.length, module.id).toBe(3)
      expect(content.exercises.length, module.id).toBeGreaterThanOrEqual(3)
      expect(content.hintLadder.length, module.id).toBe(3)
      for (const exercise of content.exercises) {
        expect(exercise.tests.length, `${module.id}/${exercise.id}`).toBe(3)
        expect(exercise.referenceSolution.trim(), `${module.id}/${exercise.id}`).not.toBe('')
        for (const test of exercise.tests) {
          expect(test.feedback.trim(), `${module.id}/${exercise.id}/${test.name}`).not.toBe('')
        }
      }
    }
  })

  it('answers every quiz mistake and resolves its misconception', () => {
    for (const module of spec.modules) {
      const content = contentOf(module)
      const responseIds = new Set(content.misconceptionResponses.map(response => response.id))
      for (const question of content.quiz) {
        for (const choice of [0, 1, 2, 3] as const) {
          if (choice === question.correctIndex) continue
          expect(question.choiceFeedback?.[choice]?.trim(), `${module.id}/${question.id}/${choice}`).toBeTruthy()
          const misconception = question.misconceptions?.[choice]
          if (misconception) {
            expect(responseIds.has(misconception), `${module.id}/${question.id}/${misconception}`).toBe(true)
          }
        }
      }
    }
  })

  it('records the source edition, attribution and licence beside the spec', () => {
    expect(sourceRecord).toContain('https://programming-26.mooc.fi/credits/')
    expect(sourceRecord).toContain('2026 edition, parts 1 to 3')
    expect(sourceRecord).toContain('CC BY-NC-SA 4.0')
    for (const name of ['Erkki Kaila', 'Antti Laaksonen', 'Matti Luukkainen', 'Arto Hellas']) {
      expect(sourceRecord).toContain(name)
    }
  })

  it('keeps every module, exercise and question id unique in the course', () => {
    const exerciseIds = spec.modules.flatMap(module => contentOf(module).exercises.map(exercise => exercise.id))
    const questionIds = spec.modules.flatMap(module => contentOf(module).quiz.map(question => question.id))
    expect(new Set(course.modules.map(module => module.id)).size).toBe(course.modules.length)
    expect(new Set(exerciseIds).size).toBe(exerciseIds.length)
    expect(new Set(questionIds).size).toBe(questionIds.length)
  })
})

describe.skipIf(!python)('the reference solutions', () => {
  it('pass every exercise test under the sandbox comparison', () => {
    for (const module of spec.modules) {
      for (const exercise of contentOf(module).exercises) {
        for (const test of exercise.tests) {
          const program = `${exercise.referenceSolution}\nprint(str(eval(${JSON.stringify(test.expression)})))`
          const run = spawnSync(python!, ['-c', program], { encoding: 'utf8' })
          const label = `${module.id}/${exercise.id}/${test.name}`
          expect(run.status, `${label}: ${run.stderr}`).toBe(0)
          expect(run.stdout.trim(), label).toBe(test.expected)
        }
      }
    }
  })
})
