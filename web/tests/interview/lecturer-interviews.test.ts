import { describe, expect, it } from 'vitest'
import type { InterviewAnalysis } from '../../shared/interview'
import { handleLecturerInterviews, type InterviewAnalysisWork } from '../../server/interview'
import { createMemoryLecturerStore } from '../../server/storage/lecturer-store'
import { createMemoryInterviewStore } from '../../server/storage/memory-interview-store'

const lecturerEmails = 'lecturer@example.com, other@example.com'
const analysis: InterviewAnalysis = { summary: 'Explains loops.', topics: [], unclear: [], followUps: [] }

function setup() {
  let now = new Date('2026-12-26T10:00:00.000Z')
  const interviews = createMemoryInterviewStore({ now: () => now })
  const lecturers = createMemoryLecturerStore([{
    id: 'intro_python',
    ownerEmail: 'lecturer@example.com',
    title: 'Python',
    enrolledCount: 2,
    masteryThreshold: 0.95,
    history: [],
    students: [
      { id: 'an-id', studentNumber: 'SWB0001', displayName: 'An', campus: 'Hanoi' },
      { id: 'binh-id', studentNumber: 'SWB0002', displayName: 'Bình', campus: null },
    ],
  }])
  const call = (change?: unknown, extra: { email?: string | null, analysis?: InterviewAnalysisWork } = {}) =>
    handleLecturerInterviews({
      email: 'lecturer@example.com',
      lecturerEmails,
      lecturers,
      interviews: () => interviews,
      change,
      now: () => now,
      ...extra,
    })
  async function answering(studentId: string) {
    const { id } = (await interviews.start(studentId))!
    await interviews.addQuestion(id, { number: 1, question: 'What is a loop?', askedAt: now.toISOString(), moduleId: 'loops', notYetStudied: false })
    await interviews.answer(id, 1, { text: 'It repeats.', at: now.toISOString(), pasted: false })
    return id
  }
  return {
    interviews,
    call,
    answering,
    later: (minutes: number) => {
      now = new Date(now.getTime() + minutes * 60_000)
    },
  }
}

const locked = { state: 'locked', startBy: null, finished: 0, lastEndedAt: null }

describe('the lecturer\'s Interview locks', () => {
  it('shows every enrolled student locked, with the course\'s number of questions', async () => {
    expect(await setup().call()).toEqual({
      now: '2026-12-26T10:00:00.000Z',
      questionCount: 5,
      students: [{ studentNumber: 'SWB0001', ...locked }, { studentNumber: 'SWB0002', ...locked }],
    })
  })

  it('unlocks one student for the minutes given, counted on the server\'s clock', async () => {
    const { call, later } = setup()
    const view = await call({ action: 'unlock', studentNumbers: ['SWB0001'], minutes: 20 })
    expect(view.students).toEqual([
      { studentNumber: 'SWB0001', ...locked, state: 'unlocked', startBy: '2026-12-26T10:20:00.000Z' },
      { studentNumber: 'SWB0002', ...locked },
    ])
    later(21)
    expect((await call()).students[0]).toEqual({ studentNumber: 'SWB0001', ...locked, state: 'missed' })
  })

  it('unlocks all but those in progress, and counts finished Interviews', async () => {
    const { call, answering, interviews, later } = setup()
    await call({ action: 'unlock', studentNumbers: ['SWB0001'], minutes: 15 })
    const id = await answering('an-id')
    const during = await call({ action: 'unlock', studentNumbers: 'all', minutes: 1 })
    expect(during.students.map(student => student.state)).toEqual(['in_progress', 'unlocked'])
    later(5)
    await interviews.end(id, 'completed', '2026-12-26T10:05:00.000Z')
    expect((await call()).students[0]).toEqual({ studentNumber: 'SWB0001', ...locked, finished: 1, lastEndedAt: '2026-12-26T10:05:00.000Z' })
  })

  it('ends an open Interview when the student is locked, and has what was answered analysed', async () => {
    const { call, answering, interviews } = setup()
    await call({ action: 'unlock', studentNumbers: 'all', minutes: 15 })
    const id = await answering('an-id')
    const work: (() => Promise<void>)[] = []
    const view = await call({ action: 'lock', studentNumbers: 'all' }, {
      analysis: { write: async () => analysis, defer: task => work.push(task) },
    })
    expect(view.students.map(student => [student.state, student.finished])).toEqual([['locked', 1], ['locked', 0]])
    expect(await interviews.read(id)).toMatchObject({ endReason: 'locked_by_lecturer', analysisStatus: 'pending' })
    await Promise.all(work.map(task => task()))
    expect(await interviews.read(id)).toMatchObject({ analysisStatus: 'ready', analysis })
  })

  it('ends an Interview left for 24 hours when the list is read', async () => {
    const { call, answering, interviews, later } = setup()
    await call({ action: 'unlock', studentNumbers: ['SWB0001'], minutes: 15 })
    const id = await answering('an-id')
    later(24 * 60 - 1)
    expect((await call()).students[0]!.state).toBe('in_progress')
    later(1)
    expect((await call()).students[0]).toMatchObject({ state: 'locked', finished: 1 })
    expect(await interviews.read(id)).toMatchObject({ endReason: 'abandoned', endedAt: '2026-12-27T10:00:00.000Z' })
  })

  it('sets the number of questions of the course', async () => {
    const { call } = setup()
    expect((await call({ action: 'set_question_count', questionCount: 15 })).questionCount).toBe(15)
  })

  it.each([
    ['no minutes', { action: 'unlock', studentNumbers: 'all', minutes: 0 }, 400, 'minutes'],
    ['more than a day', { action: 'unlock', studentNumbers: 'all', minutes: 1441 }, 400, 'minutes'],
    ['part of a minute', { action: 'unlock', studentNumbers: 'all', minutes: 1.5 }, 400, 'minutes'],
    ['too few questions', { action: 'set_question_count', questionCount: 2 }, 400, 'questions'],
    ['too many questions', { action: 'set_question_count', questionCount: 16 }, 400, 'questions'],
    ['an unknown action', { action: 'open' }, 400, 'action'],
    ['no body', null, 400, 'action'],
    ['no students', { action: 'lock', studentNumbers: [] }, 400, 'student'],
    ['an unknown student', { action: 'unlock', studentNumbers: ['SWB0001', 'SWB9999'], minutes: 15 }, 404, 'SWB9999'],
  ])('refuses %s and changes nothing', async (_, change, statusCode, words) => {
    const { call } = setup()
    await expect(call(change)).rejects.toMatchObject({ statusCode, message: expect.stringContaining(words) })
    const view = await call()
    expect(view.questionCount).toBe(5)
    expect(view.students.map(student => student.state)).toEqual(['locked', 'locked'])
  })

  it.each([
    ['nobody signed in', null, 401],
    ['a student', 'an@example.com', 403],
    ['a lecturer who owns no course', 'other@example.com', 404],
  ])('refuses %s', async (_, email, statusCode) => {
    const { call } = setup()
    await expect(call(undefined, { email })).rejects.toMatchObject({ statusCode })
    await expect(call({ action: 'unlock', studentNumbers: 'all', minutes: 15 }, { email })).rejects.toMatchObject({ statusCode })
    expect((await call()).students[0]!.state).toBe('locked')
  })
})
