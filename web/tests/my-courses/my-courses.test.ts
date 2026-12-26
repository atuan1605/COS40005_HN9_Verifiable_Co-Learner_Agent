import { describe, expect, it, vi } from 'vitest'
import { courseProgress } from '../../shared/course-progress'
import { defaultCourseId, pythonCourse, type Course } from '../../server/course'
import { handleMyCourses } from '../../server/my-courses/handle-my-courses'
import { SignInRequiredError } from '../../server/request-error'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryCourseContactStore } from '../../server/storage/course-contact-store'
import { createMemoryCourseStore, type CourseStore } from '../../server/storage/course-store'
import { createMemoryEvidenceStore, createMemoryMasteryStore, createMemoryUnlockStore } from '../../server/student-model'
import { createFakeAgents } from '../support/fake-agents'
import { handleTurn } from '../support/memory-turn'

const an = 'an'
const databases: Course = { ...pythonCourse, id: 'databases', title: 'Databases' }

const contacts = createMemoryCourseContactStore([
  { id: defaultCourseId, title: 'Python', ownerEmail: 'python.lecturer@example.com', ownerName: 'Dr. Anthony', ownerDepartment: 'Computer Science', studentIds: [an] },
  { id: 'databases', title: 'Databases', ownerEmail: null, studentIds: ['binh'] },
])

function courseRecords() {
  return {
    conversations: createMemoryConversationStore({ [an]: 'An' }),
    mastery: createMemoryMasteryStore(),
    unlocks: createMemoryUnlockStore(),
    evidence: createMemoryEvidenceStore(),
  }
}

// One student's stored records, kept apart for each course as the database keeps them.
function studentRecords() {
  const byCourse = new Map<string, ReturnType<typeof courseRecords>>()
  return (courseId: string) => {
    const records = byCourse.get(courseId) ?? courseRecords()
    byCourse.set(courseId, records)
    return records
  }
}

function read(change: Partial<Parameters<typeof handleMyCourses>[0]> = {}) {
  return handleMyCourses({
    sessionStudentId: an,
    email: 'an@example.com',
    adminEmails: 'admin@example.com',
    lecturerEmails: 'python.lecturer@example.com',
    contacts,
    courses: createMemoryCourseStore([pythonCourse, databases]),
    records: studentRecords(),
    ...change,
  })
}

describe('My courses', () => {
  it('gives a student who has not started their own course, with no progress and no last module', async () => {
    const answer = await read()
    expect(answer).toEqual({
      courses: [{
        courseId: 'intro_python',
        title: 'Python',
        lecturerName: 'Dr. Anthony',
        lecturerDepartment: 'Computer Science',
        progress: { mastered: 0, total: 11, percent: 0 },
        lastModule: null,
        canOpen: true,
      }],
    })
  })

  // A second enrolment in a course the store cannot build, as for one with no published spec.
  const twice = createMemoryCourseContactStore([
    { id: defaultCourseId, title: 'Python', ownerEmail: null, studentIds: [an] },
    { id: 'unpublished', title: 'Unpublished', ownerEmail: null, studentIds: [an] },
  ])

  it('names a lecturer who has chosen no department', async () => {
    const named = createMemoryCourseContactStore([
      { id: defaultCourseId, title: 'Python', ownerEmail: 'python.lecturer@example.com', ownerName: 'Dr. Anthony', studentIds: [an] },
    ])

    const [card] = (await read({ contacts: named })).courses

    expect(card).toMatchObject({ lecturerName: 'Dr. Anthony', lecturerDepartment: null })
  })

  it('keeps a course it cannot open, or even read, without failing the list', async () => {
    const answer = await read({ contacts: twice })
    expect(answer.courses.map(course => [course.courseId, course.canOpen])).toEqual([['intro_python', true], ['unpublished', false]])
    expect(answer.courses[1]).toMatchObject({ lecturerName: null, lecturerDepartment: null, progress: { mastered: 0, total: 0, percent: 0 }, lastModule: null })
  })

  it('fails the list when the course it serves cannot be read, so the page can offer a retry', async () => {
    const courses: CourseStore = { async course() { throw new Error('Database unavailable') } }
    await expect(read({ courses })).rejects.toThrow('Database unavailable')
  })

  // Three passed exercises put Module 1 at 0.96, above the course's mark of 0.9, and open Module 2.
  async function passedFirstModule() {
    const records = studentRecords()
    for (const exerciseId of ['say_hello', 'join_words', 'sign_the_program']) {
      await records(defaultCourseId).evidence.append({ studentId: an, moduleId: 'getting_started', exerciseId, testsPassed: 3, testsTotal: 3 })
    }
    return records
  }

  it('shows the roadmap\'s own progress for a student with no stored mastery yet, and writes nothing', async () => {
    const records = await passedFirstModule()
    const { conversations, mastery, unlocks, evidence } = records(defaultCourseId)

    const [card] = (await read({ records })).courses

    expect(card!.progress).toEqual({ mastered: 1, total: 11, percent: 9 })
    expect(await mastery.forStudent(an)).toEqual([])
    expect(await unlocks.forStudent(an)).toEqual([])
    expect(await conversations.resumePoint(an)).toBeNull()

    const { courseRoadmap } = await handleTurn({ sessionStudentId: an, body: { event: 'open' } }, conversations, undefined, { mastery, unlocks, evidence })
    expect(courseProgress(courseRoadmap)).toEqual(card!.progress)
  })

  // Module 1 was never mastered, so Module 2, at the mark, is open only if something else opened it.
  const masteredSecondOnly = pythonCourse.modules.map(({ id }) => ({
    moduleId: id, mastery: id === 'variables' ? 0.995 : 0.6, passedExercise: true, everMastered: id === 'variables',
  }))

  it('counts a recorded unlock, as the roadmap does', async () => {
    const records = studentRecords()
    await records(defaultCourseId).mastery.save(an, masteredSecondOnly)
    expect((await read({ records })).courses[0]!.progress.mastered).toBe(0)

    await records(defaultCourseId).unlocks.record(an, ['variables'])
    expect((await read({ records })).courses[0]!.progress.mastered).toBe(1)
  })

  it('keeps the unlocks an earlier threshold gave, as the roadmap does', async () => {
    const records = await passedFirstModule()
    await records(defaultCourseId).mastery.save(an, masteredSecondOnly)
    const raised: Course = { ...pythonCourse, masteryThreshold: 0.99, legacyUnlocks: { before: '2099-01-01T00:00:00Z', threshold: 0.5 } }

    const answer = await read({ records, courses: createMemoryCourseStore([raised]) })

    expect(answer.courses[0]!.progress.mastered).toBe(1)
  })

  it('shows a finished course as complete', async () => {
    // Every listed module counts toward the total, so only a course with content for all of them ends.
    const finished: Course = { ...pythonCourse, modules: pythonCourse.modules.filter(module => module.available) }
    const records = studentRecords()
    await records(defaultCourseId).mastery.save(an, finished.modules.map(({ id }) => ({ moduleId: id, mastery: 0.95, passedExercise: true, everMastered: true })))

    const answer = await read({ records, courses: createMemoryCourseStore([finished]) })

    expect(answer.courses[0]!.progress).toEqual({ mastered: finished.modules.length, total: finished.modules.length, percent: 100 })
  })

  it.each([
    { moduleId: 'variables', lastModule: { id: 'variables', name: 'Variables, Data Types, and Operators' } },
    // The id resume points were stored under before the module was renamed.
    { moduleId: 'for_loop', lastModule: { id: 'loops', name: 'Loops' } },
    { moduleId: 'removed_module', lastModule: null },
  ])('names the last module of a resume point at $moduleId', async ({ moduleId, lastModule }) => {
    const records = studentRecords()
    await records(defaultCourseId).conversations.saveResumePoint(an, { moduleId, exerciseId: 'say_hello' })

    expect((await read({ records })).courses[0]!.lastModule).toEqual(lastModule)
  })

  const opening = { id: 'getting_started', name: pythonCourse.modules[0]!.name }

  // The real turn, on the same records the course list reads.
  function studies(records: ReturnType<typeof studentRecords>, body: unknown, agents?: ReturnType<typeof createFakeAgents>) {
    const { conversations, mastery, unlocks, evidence } = records(defaultCourseId)
    return handleTurn({ sessionStudentId: an, body }, conversations, agents, { mastery, unlocks, evidence })
  }

  it('has a student who only opened the workspace still not started', async () => {
    const records = studentRecords()
    const agents = createFakeAgents({ proposal: { type: 'explain_concept', scope: 'getting_started' }, text: 'Welcome to Python.' })
    await studies(records, { event: 'open' }, agents)
    const { conversations } = records(defaultCourseId)
    expect((await conversations.messages(an, 'getting_started')).map(message => message.author)).toEqual(['teacher'])
    expect(await conversations.resumePoint(an)).toEqual({ moduleId: 'getting_started', exerciseId: 'say_hello' })

    expect((await read({ records })).courses[0]!.lastModule).toBeNull()
  })

  it('has a student who sent a message started', async () => {
    const records = studentRecords()
    await studies(records, { event: 'open' })
    const agents = createFakeAgents({ proposal: { type: 'explain_concept', scope: 'getting_started' }, text: 'A program is a list of steps.' })
    await studies(records, { event: 'message', text: 'What is a program?' }, agents)

    expect((await read({ records })).courses[0]!.lastModule).toEqual(opening)
  })

  it.each(['submission', 'quiz answer'])('has a student with only a %s started, reading the evidence once', async (kind) => {
    const records = studentRecords()
    await studies(records, { event: 'open' })
    const own = records(defaultCourseId)
    const answers = kind === 'quiz answer'
      ? [{ kind: 'quiz_answer' as const, time: '2026-01-01T00:00:00Z', moduleId: 'getting_started', questionId: 'q1', correct: false }]
      : []
    const evidence = createMemoryEvidenceStore(async () => answers)
    if (kind === 'submission') {
      await evidence.append({ studentId: an, moduleId: 'getting_started', exerciseId: 'say_hello', testsPassed: 0, testsTotal: 3 })
    }
    const forStudent = vi.fn(evidence.forStudent)
    own.evidence = { ...evidence, forStudent }

    expect((await read({ records })).courses[0]!.lastModule).toEqual(opening)
    expect(forStudent).toHaveBeenCalledTimes(1)
  })

  it('reads the evidence once when both the progress and the start need it', async () => {
    const records = await passedFirstModule()
    const own = records(defaultCourseId)
    await own.conversations.saveResumePoint(an, { moduleId: 'getting_started', exerciseId: 'say_hello' })
    const forStudent = vi.fn(own.evidence.forStudent)
    own.evidence = { ...own.evidence, forStudent }

    expect((await read({ records })).courses[0]!.lastModule).toEqual(opening)
    expect(forStudent).toHaveBeenCalledTimes(1)
  })

  it('has a student on the first module\'s second exercise started, without reading their messages', async () => {
    const records = studentRecords()
    const { conversations } = records(defaultCourseId)
    await conversations.saveResumePoint(an, { moduleId: 'getting_started', exerciseId: 'join_words' })
    const messages = vi.spyOn(conversations, 'messages')

    expect((await read({ records })).courses[0]!.lastModule).toEqual(opening)
    expect(messages).not.toHaveBeenCalled()
  })

  it('reads each course from its own records', async () => {
    const records = studentRecords()
    await records('databases').conversations.saveResumePoint(an, { moduleId: 'variables', exerciseId: 'say_hello' })
    const both = createMemoryCourseContactStore([
      { id: defaultCourseId, title: 'Python', ownerEmail: null, studentIds: [an] },
      { id: 'databases', title: 'Databases', ownerEmail: null, studentIds: [an] },
    ])

    const answer = await read({ records, contacts: both })

    expect(answer.courses.map(course => course.lastModule?.id ?? null)).toEqual([null, 'variables'])
  })

  it('gives only the caller\'s own courses, and no lecturer address', async () => {
    const answer = await read()
    expect(answer.courses.map(course => course.courseId)).toEqual(['intro_python'])
    expect(JSON.stringify(answer)).not.toContain('@')
  })

  it('gives a student enrolled in nothing an empty list', async () => {
    expect(await read({ sessionStudentId: 'dung', email: 'dung@example.com' })).toEqual({ courses: [] })
  })

  it.each(['admin@example.com', 'python.lecturer@example.com'])('gives %s no courses, being never a student', async (email) => {
    // Enrolled in the store, so it is the role that keeps the courses back.
    expect(await read({ email })).toEqual({ courses: [] })
  })

  it('refuses a signed-out caller', async () => {
    await expect(read({ sessionStudentId: null, email: null })).rejects.toThrow(SignInRequiredError)
  })
})

