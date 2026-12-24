import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { courseFromSpec, defaultCourseId, parseCourseSpec, pythonCourseSpec } from '../../server/course'
import { handleCourseSpec, handleLecturer } from '../../server/lecturer/handle-lecturer'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import type { CourseStore } from '../../server/storage/course-store'
import { createMemoryLecturerStore, type LecturerStore } from '../../server/storage/lecturer-store'
import {
  createMasteryRecalculator,
  createMemoryEvidenceStore,
  createMemoryMasteryStore,
  createMemoryUnlockStore,
} from '../../server/student-model'
import { handleTurn } from '../support/memory-turn'

// The refreshed Python course: one draft a lecturer imports on /lecturer, previews and publishes.
// The committed JSON is the artifact; the database holds the published copy.
const json = readFileSync(new URL('../../course-specs/intro-python.json', import.meta.url), 'utf8')
const licence = readFileSync(new URL('../../course-specs/LICENSE.md', import.meta.url), 'utf8')
const spec = parseCourseSpec(json)
const course = courseFromSpec(spec)

// The sandbox executes the student code and compares str(eval(expression)) with the expectation, so
// the reference solutions are checked the same way when a local Python is available.
const python = ['python', 'python3'].find(command => spawnSync(command, ['-c', 'print(1)'], { encoding: 'utf8' }).status === 0)

const contentOf = (module: (typeof spec.modules)[number]) => {
  if (!module.content) throw new Error(`${module.id} has no content`)
  return module.content
}

describe('the refreshed Python course spec', () => {
  it('is one course over Helsinki MOOC parts 1 to 5 with every module available', () => {
    expect(spec.courseId).toBe(defaultCourseId)
    expect(spec.masteryThreshold).toBe(0.9)
    expect(spec.parts).toEqual([
      'Part 1: First programs',
      'Part 2: Choices and loops',
      'Part 3: Strings and functions',
      'Part 4: Lists',
      'Part 5: More data structures',
    ])
    expect(course.modules.map(module => module.id)).toEqual([
      'getting_started',
      'variables',
      'arithmetic',
      'conditionals',
      'loops',
      'strings',
      'functions',
      'lists_and_tuples',
      'more_lists',
      'dictionaries',
    ])
    expect(course.modules.every(module => module.available)).toBe(true)
    const partIndexes = course.modules.map(module => spec.parts.indexOf(module.part))
    expect(partIndexes).toEqual([...partIndexes].sort((left, right) => left - right))
    expect(new Set(course.modules.map(module => module.part))).toEqual(new Set(spec.parts))
  })

  it('gives every module materials, a quiz, exercises with tested feedback and hints', () => {
    for (const module of spec.modules) {
      const content = contentOf(module)
      expect(content.materials.some(block => block.type === 'text'), module.id).toBe(true)
      expect(content.materials.some(block => block.type === 'code'), module.id).toBe(true)
      expect(content.quiz.length, module.id).toBe(3)
      expect(content.exercises.length, module.id).toBe(3)
      expect(content.hintLadder.length, module.id).toBe(3)
      for (const exercise of content.exercises) {
        expect(exercise.referenceSolution.trim(), `${module.id}/${exercise.id}`).not.toBe('')
        for (const test of exercise.tests) expect(test.feedback?.trim(), `${module.id}/${exercise.id}/${test.name}`).toBeTruthy()
      }
      for (const question of content.quiz) {
        for (const choice of [0, 1, 2, 3] as const) {
          if (choice === question.correctIndex) continue
          expect(question.choiceFeedback?.[choice]?.trim(), `${module.id}/${question.id}/${choice}`).toBeTruthy()
        }
      }
    }
  })

  it('keeps the materials condensed, with credited Helsinki diagrams', () => {
    for (const module of spec.modules) {
      const size = JSON.stringify(contentOf(module).materials).length
      expect(size, module.id).toBeGreaterThan(2000)
      expect(size, module.id).toBeLessThan(7000)
    }
    const images = spec.modules.flatMap(module => contentOf(module).materials.filter(block => block.type === 'image'))
    expect(images.length).toBeGreaterThanOrEqual(10)
    expect(images.length).toBeLessThanOrEqual(15)
    for (const module of spec.modules) {
      const blocks = contentOf(module).materials
      blocks.forEach((block, index) => {
        if (block.type !== 'image') return
        expect(block.url, module.id).toMatch(/\/course-images\/intro_python\/helsinki\/[\w-]+\.webp$/)
        expect(block.alt.trim(), module.id).not.toBe('')
        const caption = blocks[index + 1]
        expect(caption?.type === 'text' && caption.markdown, `${module.id} caption`).toContain('University of Helsinki MOOC, CC BY-NC-SA 4.0')
      })
    }
  })

  it('keeps every module, exercise and question id unique', () => {
    const exerciseIds = spec.modules.flatMap(module => contentOf(module).exercises.map(exercise => exercise.id))
    const questionIds = spec.modules.flatMap(module => contentOf(module).quiz.map(question => question.id))
    expect(new Set(exerciseIds).size).toBe(exerciseIds.length)
    expect(new Set(questionIds).size).toBe(questionIds.length)
  })

  // Evidence is keyed by module and exercise id, so a module or exercise the stored course already
  // had keeps its id, and a student's earlier work still counts after publishing (ADR 0008).
  it('keeps the module and exercise ids of the stored course that had content', () => {
    for (const stored of pythonCourseSpec.modules.filter(module => module.content)) {
      const refreshed = spec.modules.find(module => module.id === stored.id)
      expect(refreshed, stored.id).toBeDefined()
      const exerciseIds = contentOf(refreshed!).exercises.map(exercise => exercise.id)
      for (const exercise of stored.content!.exercises) expect(exerciseIds, `${stored.id}/${exercise.id}`).toContain(exercise.id)
    }
  })

  it('records the edition, attribution, licence and corpus sources in the licensing note', () => {
    for (const text of [
      'https://programming-26.mooc.fi/credits/',
      '2026 edition, parts 1 to 5',
      'CC BY-NC-SA 4.0',
      'Erkki Kaila',
      'Antti Laaksonen',
      'Matti Luukkainen',
      'Arto Hellas',
      'https://allendowney.github.io/ThinkPython/',
      'https://ocw.mit.edu/pages/privacy-and-terms-of-use/',
      'intro-python.json',
    ]) expect(licence).toContain(text)
  })
})

describe('publishing the refreshed course', () => {
  const lecturerEmail = 'lecturer@example.com'
  const lecturerEmails = lecturerEmail
  const an = '6f1b0c1e-1111-4111-8111-111111111111'
  const seeded = { action: 'seeded' as const, actorEmail: lecturerEmail, time: '2026-11-14T08:00:00Z' }

  function setup() {
    const store: LecturerStore = createMemoryLecturerStore([{
      ownerEmail: lecturerEmail,
      id: defaultCourseId,
      title: pythonCourseSpec.title,
      enrolledCount: 1,
      masteryThreshold: 0.9,
      history: [seeded],
      students: [],
      spec: pythonCourseSpec,
    }])
    const courses: CourseStore = {
      async course(courseId) {
        return courseFromSpec((await store.exportSpec(lecturerEmail, courseId)) ?? pythonCourseSpec)
      },
    }
    return { store, courses, request: { email: lecturerEmail, lecturerEmails, store } }
  }

  it('previews the draft without changing what students see', async () => {
    const { store, request } = setup()
    await handleCourseSpec({ ...request, action: 'import', json })
    const preview = await handleCourseSpec({ ...request, action: 'preview', courseId: defaultCourseId })
    expect(preview.draft).toBe(true)
    expect(preview.modules.map(module => module.id)).toEqual(course.modules.map(module => module.id))
    expect(JSON.stringify(preview)).not.toContain('referenceSolution')
    expect(await store.exportSpec(lecturerEmail, defaultCourseId)).toEqual(pythonCourseSpec)
    expect((await handleLecturer(request)).courses[0]?.history).toEqual([seeded])
  })

  it('publishes through the normal flow, keeps earlier evidence and shows students the new course', async () => {
    const { courses, request } = setup()
    const evidence = createMemoryEvidenceStore()
    for (const exerciseId of ['say_hello', 'join_words', 'sign_the_program']) {
      await evidence.append({ studentId: an, moduleId: 'getting_started', exerciseId, testsPassed: 3, testsTotal: 3 })
    }
    const before = await evidence.forStudent(an)
    const mastery = createMemoryMasteryStore()
    await handleCourseSpec({ ...request, action: 'import', json })
    await handleCourseSpec({
      ...request,
      action: 'publish',
      courseId: defaultCourseId,
      recalculate: createMasteryRecalculator({
        course: courseId => courses.course(courseId),
        enrolledStudentIds: async () => [an],
        evidence: () => evidence,
        mastery: () => mastery,
      }),
    })

    expect(await handleCourseSpec({ ...request, action: 'export', courseId: defaultCourseId })).toEqual(spec)
    expect((await handleLecturer(request)).courses[0]?.history[0]).toMatchObject({ action: 'course_spec_imported' })
    // Publishing appends nothing to and removes nothing from the evidence ledger.
    expect(await evidence.forStudent(an)).toEqual(before)
    const rows = await mastery.forStudent(an)
    expect(rows.map(row => row.moduleId)).toEqual(course.modules.map(module => module.id))
    expect(rows.find(row => row.moduleId === 'getting_started')!.mastery).toBeGreaterThan(0.9)

    const state = await handleTurn(
      { sessionStudentId: an, body: { event: 'open' } },
      createMemoryConversationStore({ [an]: 'An' }),
      undefined,
      { evidence, mastery, unlocks: createMemoryUnlockStore(), courses },
    )
    expect(state.courseRoadmap.map(module => module.id)).toEqual(course.modules.map(module => module.id))
    expect(state.courseRoadmap.find(module => module.id === 'getting_started')!.state).toBe('mastered')
    expect(state.courseRoadmap.find(module => module.id === 'variables')!.state).toBe('open')
    // The workspace opens on the first module not yet mastered, with that module's new content.
    expect(state.workingArea.moduleId).toBe('variables')
    const current = contentOf(spec.modules.find(module => module.id === 'variables')!)
    expect(state.workingArea.materials).toEqual(current.materials)
    expect(state.workingArea.exercises.map(exercise => exercise.id)).toEqual(current.exercises.map(exercise => exercise.id))
    expect(state.workingArea.quiz.map(question => question.id)).toEqual(current.quiz.map(question => question.id))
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
          // print adds one newline; remove exactly that one so an expected trailing newline survives.
          // Windows Python writes CRLF, so normalise the line ending before comparing.
          const output = run.stdout.replace(/\r\n/g, '\n').replace(/\n$/, '')
          expect(output, label).toBe(test.expected)
        }
      }
    }
  })
})
