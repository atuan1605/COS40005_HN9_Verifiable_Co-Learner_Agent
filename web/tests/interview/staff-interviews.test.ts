import { describe, expect, it } from 'vitest'
import type { InterviewAnalysis } from '../../shared/interview'
import { handleStaffInterviews, type InterviewAnalysisWork } from '../../server/interview'
import { createMemoryInterviewStore } from '../../server/storage/memory-interview-store'
import { createMemoryStaffAccessLog } from '../../server/storage/staff-access-log'
import { createMemoryStaffReviewStore } from '../../server/storage/staff-review-store'

const adminEmails = 'owner@example.com'
const lecturerEmails = 'lecturer@example.com, other@example.com'
const analysis: InterviewAnalysis = { summary: 'Explains loops.', topics: [], unclear: [], followUps: [] }

function setup() {
  let now = new Date('2026-12-26T10:00:00.000Z')
  const interviews = createMemoryInterviewStore({ now: () => now })
  const accessLog = createMemoryStaffAccessLog()
  const store = createMemoryStaffReviewStore({
    students: [
      { id: 'an-id', displayName: 'An', studentNumber: 'SWB0001', campus: 'Hanoi', email: 'an@example.com' },
      { id: 'binh-id', displayName: 'Bình', studentNumber: 'SWB0002', campus: null, email: 'binh@example.com' },
    ],
    courses: [
      { id: 'intro_python', ownerEmail: 'lecturer@example.com', enrolled: ['an-id'] },
      { id: 'other_course', ownerEmail: 'other@example.com', enrolled: ['binh-id'] },
    ],
  })
  // What had been logged each time the Interviews were read.
  const loggedAtRead: number[] = []
  const work: (() => Promise<void>)[] = []
  const written: string[] = []
  const writer = (result: () => Promise<InterviewAnalysis | null> = async () => analysis): InterviewAnalysisWork => ({
    write: async (interview) => {
      written.push(interview.id)
      return result()
    },
    defer: task => work.push(task),
  })
  const call = (extra: Partial<Parameters<typeof handleStaffInterviews>[0]> = {}) => handleStaffInterviews({
    email: 'lecturer@example.com',
    adminEmails,
    lecturerEmails,
    studentNumber: 'SWB0001',
    store,
    accessLog,
    interviews: () => ({
      ...interviews,
      forStudents: (ids) => {
        loggedAtRead.push(accessLog.rows.length)
        return interviews.forStudents(ids)
      },
    }),
    now: () => now,
    ...extra,
  })
  async function sat({ answered = true, ended = true } = {}) {
    await interviews.unlock(['an-id'], new Date(now.getTime() + 60_000).toISOString())
    const { id } = (await interviews.start('an-id'))!
    await interviews.addQuestion(id, { number: 1, question: 'What is a loop?', askedAt: now.toISOString(), moduleId: 'loops', notYetStudied: true })
    if (answered) await interviews.answer(id, 1, { text: 'It repeats.', at: now.toISOString(), pasted: true })
    if (ended) await interviews.end(id, 'completed', now.toISOString())
    return id
  }
  return {
    interviews,
    accessLog,
    loggedAtRead,
    written,
    writer,
    call,
    sat,
    finishWork: () => Promise.all(work.splice(0).map(task => task())),
    later: (minutes: number) => {
      now = new Date(now.getTime() + minutes * 60_000)
    },
  }
}

const log = {
  questionCount: 5,
  startedAt: '2026-12-26T10:00:00.000Z',
  endedAt: '2026-12-26T10:00:00.000Z',
  endReason: 'completed',
  turns: [{ number: 1, question: 'What is a loop?', askedAt: '2026-12-26T10:00:00.000Z', answer: 'It repeats.', answeredAt: '2026-12-26T10:00:00.000Z', pasted: true }],
}

describe('staff reading a student\'s Interviews', () => {
  it('gives the owning lecturer the log and the analysis, logging the opening before reading', async () => {
    const { call, sat, interviews, accessLog, loggedAtRead } = setup()
    const id = await sat()
    await interviews.claimAnalysis(id)
    await interviews.saveAnalysis(id, analysis)

    expect(await call()).toEqual({
      student: { displayName: 'An', studentNumber: 'SWB0001' },
      interviews: [{ id, ...log, analysis: { status: 'ready', analysis } }],
    })
    expect(accessLog.rows).toMatchObject([{ actorEmail: 'lecturer@example.com', actorRole: 'lecturer', studentId: 'an-id', courseId: 'intro_python', opened: 'interviews' }])
    expect(loggedAtRead[0]).toBe(1)
  })

  it('reads nothing when the opening cannot be logged', async () => {
    const { call, loggedAtRead } = setup()
    const failing = { record: async () => {
      throw new Error('log down')
    }, list: async () => [] }
    await expect(call({ accessLog: failing })).rejects.toThrow('log down')
    expect(loggedAtRead).toEqual([])
  })

  it('gives the administrator the log with no sign of an analysis, and logs nothing', async () => {
    const { call, sat, interviews, accessLog } = setup()
    const id = await sat()
    await interviews.claimAnalysis(id)
    await interviews.saveAnalysis(id, analysis)

    const view = await call({ email: 'owner@example.com' })
    expect(view.interviews).toEqual([{ id, ...log }])
    expect(JSON.stringify(view)).not.toMatch(/analysis|Explains loops/i)
    expect(accessLog.rows).toEqual([])
  })

  it.each([
    ['nobody signed in', null, 401],
    ['a student', 'an@example.com', 403],
    ['the lecturer of another course', 'other@example.com', 403],
  ])('refuses %s, logging and reading nothing', async (_, email, statusCode) => {
    const { call, sat, accessLog, loggedAtRead } = setup()
    const id = await sat()
    await expect(call({ email })).rejects.toMatchObject({ statusCode })
    await expect(call({ email, retry: { interviewId: id } })).rejects.toMatchObject({ statusCode })
    expect(accessLog.rows).toEqual([])
    expect(loggedAtRead).toEqual([])
  })

  it('answers an unknown Student number with 404 for the administrator', async () => {
    await expect(setup().call({ email: 'owner@example.com', studentNumber: 'SWB9999' })).rejects.toMatchObject({ statusCode: 404 })
  })

  it('shows an Interview in progress with nothing to analyse', async () => {
    const { call, sat } = setup()
    await sat({ answered: false, ended: false })
    expect((await call()).interviews).toMatchObject([{ endedAt: null, analysis: { status: 'none' } }])
  })

  it('ends an Interview left for 24 hours and has it analysed, once, after the reply', async () => {
    const { call, sat, later, written, writer, finishWork } = setup()
    const id = await sat({ ended: false })
    later(24 * 60)
    const work = writer()
    const first = await call({ analysis: work })
    expect(first.interviews).toMatchObject([{ endReason: 'abandoned', analysis: { status: 'pending' } }])
    expect(written).toEqual([])
    await call({ analysis: work })
    await finishWork()
    expect(written).toEqual([id])
    expect((await call({ analysis: work })).interviews[0]!.analysis).toEqual({ status: 'ready', analysis })
  })

  it('retries a failed analysis only when the owning lecturer asks', async () => {
    const { call, sat, writer, written, finishWork, accessLog, interviews } = setup()
    const id = await sat()
    const failing = writer(async () => {
      throw new Error('model down')
    })
    await call({ analysis: failing })
    await finishWork()
    expect((await interviews.read(id))!.analysisStatus).toBe('failed')

    // Reading does not ask again, and neither may the administrator.
    expect((await call({ analysis: writer() })).interviews[0]!.analysis).toEqual({ status: 'failed' })
    await expect(call({ email: 'owner@example.com', retry: { interviewId: id }, analysis: writer() })).rejects.toMatchObject({ statusCode: 403 })
    expect(written).toHaveLength(1)

    const logged = accessLog.rows.length
    expect((await call({ retry: { interviewId: id }, analysis: writer() })).interviews[0]!.analysis).toEqual({ status: 'pending' })
    expect(accessLog.rows).toHaveLength(logged + 1)
    await finishWork()
    expect((await interviews.read(id))!.analysis).toEqual(analysis)
  })

  it('refuses a retry of an Interview that is not this student\'s', async () => {
    const { call, interviews, writer, written } = setup()
    await interviews.unlock(['binh-id'], '2026-12-26T10:01:00.000Z')
    const { id } = (await interviews.start('binh-id'))!
    await expect(call({ retry: { interviewId: id }, analysis: writer() })).rejects.toMatchObject({ statusCode: 404 })
    expect(written).toEqual([])
  })
})
