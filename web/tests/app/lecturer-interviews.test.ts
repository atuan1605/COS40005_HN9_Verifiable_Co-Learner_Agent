import { describe, expect, it, vi } from 'vitest'
import type { LecturerInterviewRequest, LecturerInterviewStudent, LecturerInterviewView } from '../../shared/interview'
import {
  createLecturerInterviews, interviewAction, interviewStateText, wholeNumberIn,
} from '../../app/lecturer/interviews'

const now = '2026-12-01T10:00:00.000Z'

function student(part: Partial<LecturerInterviewStudent> = {}): LecturerInterviewStudent {
  return { studentNumber: '1', state: 'locked', startBy: null, finished: 0, lastEndedAt: null, ...part }
}

describe('a student\'s Interview state in words', () => {
  const at = Date.parse(now)

  it('names a locked, running and missed Interview', () => {
    expect(interviewStateText(student(), at)).toBe('Locked')
    expect(interviewStateText(student({ state: 'in_progress' }), at)).toBe('In progress')
    expect(interviewStateText(student({ state: 'missed' }), at)).toBe('Missed')
  })

  it('counts the minutes left to start, rounded up', () => {
    const unlocked = student({ state: 'unlocked', startBy: '2026-12-01T10:14:01.000Z' })
    expect(interviewStateText(unlocked, at)).toBe('Unlocked, 15 min left')
  })

  it('is missed once the Start window has passed on screen', () => {
    const unlocked = student({ state: 'unlocked', startBy: now })
    expect(interviewStateText(unlocked, at)).toBe('Missed')
  })

  it('adds how many Interviews have ended', () => {
    expect(interviewStateText(student({ finished: 2 }), at)).toBe('Locked · 2 finished')
  })
})

describe('the button beside a student', () => {
  it('locks an unlocked or running Interview and unlocks the rest', () => {
    const at = Date.parse(now)
    const open = student({ state: 'unlocked', startBy: '2026-12-01T10:05:00.000Z' })
    expect(interviewAction(open, at)).toBe('lock')
    expect(interviewAction(student({ state: 'in_progress' }), at)).toBe('lock')
    expect(interviewAction(student(), at)).toBe('unlock')
    expect(interviewAction(student({ state: 'missed' }), at)).toBe('unlock')
    expect(interviewAction(open, Date.parse('2026-12-01T10:05:00.000Z'))).toBe('unlock')
  })
})

describe('the minutes and questions fields', () => {
  it('accept whole numbers inside the limits only', () => {
    const limits = { min: 3, max: 15 }
    expect(wholeNumberIn(5, limits)).toBe(5)
    expect(wholeNumberIn('15', limits)).toBe(15)
    for (const value of ['', '2', 16, 4.5, 'five']) expect(wholeNumberIn(value, limits)).toBeNull()
  })
})

function view(...students: LecturerInterviewStudent[]): LecturerInterviewView {
  return { now, questionCount: 5, students }
}

function fake(current: LecturerInterviewView) {
  const server = {
    current,
    read: vi.fn(async () => server.current),
    change: vi.fn(async (_request: LecturerInterviewRequest) => server.current),
  }
  return server
}

describe('the lecturer\'s Interview locks', () => {
  it('reads the view and keeps the server\'s clock moving', async () => {
    let clock = 1000
    const interviews = createLecturerInterviews(fake(view(student())), () => clock)
    await interviews.load()
    clock += 60_000
    expect(interviews.serverNow()).toBe(Date.parse(now) + 60_000)
    expect(interviews.view.value?.students).toHaveLength(1)
  })

  it('says it failed to read, and reads again when asked', async () => {
    const server = fake(view())
    server.read.mockRejectedValueOnce(new Error('down'))
    const interviews = createLecturerInterviews(server)
    await interviews.load()
    expect(interviews.loadFailed.value).toBe(true)
    await interviews.load()
    expect(interviews.loadFailed.value).toBe(false)
  })

  it('unlocks with the minutes given', async () => {
    const server = fake(view(student()))
    const interviews = createLecturerInterviews(server)
    await interviews.change({ action: 'unlock', studentNumbers: 'all', minutes: 20 })
    expect(server.change).toHaveBeenCalledWith({ action: 'unlock', studentNumbers: 'all', minutes: 20 })
    expect(interviews.view.value).toBe(server.current)
  })

  it('locks at once when nobody is in the middle of an Interview', async () => {
    const server = fake(view(student({ state: 'unlocked', startBy: '2026-12-01T10:05:00.000Z' })))
    const interviews = createLecturerInterviews(server)
    await interviews.lock('all')
    expect(server.change).toHaveBeenCalledWith({ action: 'lock', studentNumbers: 'all' })
    expect(interviews.pendingLock.value).toBeNull()
  })

  it('asks first when locking would end an Interview, on a fresh read', async () => {
    const server = fake(view(student()))
    const interviews = createLecturerInterviews(server)
    await interviews.load()
    server.current = view(student({ state: 'in_progress' }), student({ studentNumber: '2', state: 'in_progress' }))

    await interviews.lock(['2'])
    expect(server.change).not.toHaveBeenCalled()
    expect(interviews.pendingLock.value).toEqual({ studentNumbers: ['2'], ending: ['2'] })

    await interviews.confirmLock()
    expect(server.change).toHaveBeenCalledWith({ action: 'lock', studentNumbers: ['2'] })
    expect(interviews.pendingLock.value).toBeNull()
  })

  it('drops the lock when the lecturer keeps the Interview going', async () => {
    const server = fake(view(student({ state: 'in_progress' })))
    const interviews = createLecturerInterviews(server)
    await interviews.lock('all')
    interviews.cancelLock()
    await interviews.confirmLock()
    expect(server.change).not.toHaveBeenCalled()
  })

  it('does not lock when it cannot check who is in an Interview', async () => {
    const server = fake(view(student()))
    server.read.mockRejectedValueOnce(new Error('down'))
    const interviews = createLecturerInterviews(server)
    await interviews.lock('all')
    expect(server.change).not.toHaveBeenCalled()
    expect(interviews.changeFailed.value).toBe(true)
  })

  it('reports a change that failed and ignores a second press while one is under way', async () => {
    const server = fake(view(student()))
    server.change.mockRejectedValueOnce(new Error('down'))
    const interviews = createLecturerInterviews(server)
    const first = interviews.change({ action: 'set_question_count', questionCount: 6 })
    const second = interviews.change({ action: 'set_question_count', questionCount: 6 })
    expect(await first).toBe(false)
    expect(await second).toBe(false)
    expect(server.change).toHaveBeenCalledTimes(1)
    expect(interviews.changeFailed.value).toBe(true)
  })
})
