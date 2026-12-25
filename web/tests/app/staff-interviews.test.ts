import { describe, expect, it, vi } from 'vitest'
import type { InterviewTurn, StaffInterview, StaffInterviews } from '../../shared/interview'
import { analysisNote, createStaffInterviews, interviewOutcome, timeTakenText } from '../../app/review/interviews'

function turn(part: Partial<InterviewTurn> = {}): InterviewTurn {
  return {
    number: 1, question: 'What is a loop?', askedAt: '2026-12-01T10:00:00.000Z',
    answer: 'It repeats.', answeredAt: '2026-12-01T10:00:45.000Z', pasted: false, ...part,
  }
}

function interview(part: Partial<StaffInterview> = {}): StaffInterview {
  return {
    id: 'i1', questionCount: 5, startedAt: '2026-12-01T10:00:00.000Z',
    endedAt: '2026-12-01T10:09:00.000Z', endReason: 'completed', turns: [turn()], ...part,
  }
}

describe('the time an answer took', () => {
  it('is from the question to the answer', () => {
    expect(timeTakenText(turn())).toBe('45 s')
    expect(timeTakenText(turn({ answeredAt: '2026-12-01T10:02:05.000Z' }))).toBe('2 min 5 s')
  })

  it('is nothing for a question never answered', () => {
    expect(timeTakenText(turn({ answer: null, answeredAt: null }))).toBeNull()
  })
})

describe('how an Interview stands', () => {
  it('counts the answers and says why it ended', () => {
    const turns = [turn(), turn({ number: 2, answer: null, answeredAt: null })]
    expect(interviewOutcome(interview({ turns, endReason: 'ended_by_student' }))).toBe('Ended by the student · 1 of 5 answered')
    expect(interviewOutcome(interview({ endReason: 'completed' }))).toBe('All questions answered · 1 of 5 answered')
    expect(interviewOutcome(interview({ endReason: 'locked_by_lecturer' }))).toBe('Locked by the lecturer · 1 of 5 answered')
    expect(interviewOutcome(interview({ endReason: 'abandoned' }))).toBe('Left unfinished · 1 of 5 answered')
    expect(interviewOutcome(interview({ endReason: null, endedAt: null }))).toBe('In progress · 1 of 5 answered')
  })
})

describe('where there is no analysis to show', () => {
  it('says nothing to a reader who is sent none', () => {
    expect(analysisNote(interview())).toBeNull()
  })

  it('says why to the lecturer', () => {
    expect(analysisNote(interview({ analysis: { status: 'pending' } }))).toBe('The analysis is being written.')
    expect(analysisNote(interview({ analysis: { status: 'failed' } }))).toBe('The analysis could not be written.')
    expect(analysisNote(interview({ analysis: { status: 'none' } }))).toBe('There are no answers, so there is no analysis.')
    expect(analysisNote(interview({ endedAt: null, analysis: { status: 'none' } }))).toBe('The analysis is written after the Interview ends.')
  })
})

const record: StaffInterviews = {
  student: { displayName: 'An', studentNumber: '1' },
  interviews: [interview({ analysis: { status: 'failed' } })],
}

function fake() {
  return {
    read: vi.fn(async () => record),
    retry: vi.fn(async (_id: string): Promise<StaffInterviews> => ({
      ...record, interviews: [interview({ analysis: { status: 'pending' } })],
    })),
  }
}

describe('opening the Interviews section', () => {
  it('reads only when opened, and only once however often it is opened', async () => {
    const api = fake()
    const section = createStaffInterviews(api)
    expect(api.read).not.toHaveBeenCalled()
    await Promise.all([section.open(), section.open()])
    await section.open()
    expect(api.read).toHaveBeenCalledTimes(1)
    expect(section.data.value).toBe(record)
  })

  it('can be read again after it failed, or when the reader asks', async () => {
    const api = fake()
    api.read.mockRejectedValueOnce(new Error('down'))
    const section = createStaffInterviews(api)
    await section.open()
    expect(section.failed.value).toBe(true)
    await section.reload()
    expect(section.failed.value).toBe(false)
    await section.reload()
    expect(api.read).toHaveBeenCalledTimes(3)
  })

  it('asks for a failed analysis again and shows the answer', async () => {
    const api = fake()
    const section = createStaffInterviews(api)
    await section.open()
    await section.retry('i1')
    expect(api.retry).toHaveBeenCalledWith('i1')
    expect(section.data.value?.interviews[0]?.analysis).toEqual({ status: 'pending' })
    expect(section.retryFailed.value).toBeNull()
  })

  it('names the Interview whose retry failed', async () => {
    const api = fake()
    api.retry.mockRejectedValueOnce(new Error('down'))
    const section = createStaffInterviews(api)
    await section.open()
    await section.retry('i1')
    expect(section.retryFailed.value).toBe('i1')
    expect(section.data.value).toBe(record)
  })
})
