import { describe, expect, it } from 'vitest'
import type { InterviewLog, InterviewRequest, StudentInterviewView } from '../../shared/interview'
import {
  createInterviewClient,
  emptyInterviewState,
  lockedTexts,
  minutesLeft,
  openQuestion,
  teacherPaused,
} from '../../app/workspace/interview'

const turn = (number: number, answer: string | null = null) => ({
  number,
  question: `Question ${number}?`,
  askedAt: '2026-12-25T10:00:00.000Z',
  answer,
  answeredAt: answer === null ? null : '2026-12-25T10:01:00.000Z',
  pasted: false,
})
const log = (turns: InterviewLog['turns'], ended = false): InterviewLog => ({
  id: 'i1',
  questionCount: 3,
  startedAt: '2026-12-25T10:00:00.000Z',
  endedAt: ended ? '2026-12-25T10:05:00.000Z' : null,
  endReason: ended ? 'locked_by_lecturer' : null,
  turns,
})
const view = (partial: Partial<StudentInterviewView> = {}): StudentInterviewView => ({
  state: 'locked',
  now: '2026-12-25T10:00:00.000Z',
  startBy: null,
  questionCount: 3,
  current: null,
  past: [],
  ...partial,
})
const asking = (...turns: InterviewLog['turns']) => view({ state: 'in_progress', current: log(turns) })

// A server that answers each request with the next step; an Error step is a failed request.
function server(...steps: (StudentInterviewView | Error)[]) {
  const sent: InterviewRequest[] = []
  const state = emptyInterviewState()
  const client = createInterviewClient(state, async (body) => {
    sent.push(body)
    const step = steps.shift()
    if (!step || step instanceof Error) throw step ?? new Error('unexpected request')
    return step
  })
  return { state, client, sent }
}

describe('the locked and unlocked page', () => {
  it('tells a locked student to contact the lecturer, and a late one that the time passed', () => {
    expect(lockedTexts('locked')).toEqual(['This interview is locked. Any issues? Contact your lecturer.'])
    expect(lockedTexts('missed')).toEqual([
      'This interview is locked. Any issues? Contact your lecturer.',
      'The time to start has passed.',
    ])
  })

  it('counts down from the server clock, not the browser one', () => {
    const unlocked = view({ state: 'unlocked', startBy: '2026-12-25T10:15:00.000Z' })
    expect(minutesLeft(unlocked, 0)).toBe(15)
    expect(minutesLeft(unlocked, 30_000)).toBe(15)
    expect(minutesLeft(unlocked, 14 * 60_000 + 1)).toBe(1)
    expect(minutesLeft(unlocked, 20 * 60_000)).toBe(0)
  })
})

describe('answering', () => {
  it('sends the answer for the open question, marked when any of it was pasted', async () => {
    const { state, client, sent } = server(asking(turn(1)), asking(turn(1, 'A loop repeats.'), turn(2)))
    await client.read()
    client.type('A loop', 'insertText')
    client.type('A loop repeats.', 'insertFromPaste')
    await client.send()
    expect(sent[1]).toEqual({ action: 'answer', interviewId: 'i1', number: 1, answer: 'A loop repeats.', pasted: true })
    expect(state.draft).toBe('')
    expect(state.pasted).toBe(false)
    expect(openQuestion(state.view)?.number).toBe(2)
  })

  it('forgets a paste once the box is emptied', async () => {
    const { state, client } = server(asking(turn(1)))
    await client.read()
    client.type('copied', 'insertFromPaste')
    client.type('', 'deleteContentBackward')
    client.type('mine', 'insertText')
    expect(state.pasted).toBe(false)
  })

  it('keeps the text after a failed send, and sends the same answer again', async () => {
    const down = new Error('offline')
    const { state, client, sent } = server(asking(turn(1)), down, down, asking(turn(1, 'mine'), turn(2)))
    await client.read()
    client.type('mine', 'insertText')
    await client.send()
    expect(state.draft).toBe('mine')
    expect(state.error).toBe('Your answer was not sent. Your text is still here. Try again.')
    await client.send()
    expect(sent.at(-1)).toEqual(sent[1])
    expect(state.draft).toBe('')
    expect(state.error).toBe('')
  })

  it('moves on when the answer was stored but the reply was lost', async () => {
    const { state, client } = server(asking(turn(1)), new Error('lost'), asking(turn(1, 'mine'), turn(2)))
    await client.read()
    client.type('mine', 'insertText')
    await client.send()
    expect(state.draft).toBe('')
    expect(state.error).toBe('')
    expect(state.unsent).toBeNull()
  })

  it('shows the text that was not saved when the Interview ended first', async () => {
    const ended = view({ past: [log([turn(1)], true)] })
    const { state, client } = server(asking(turn(1)), ended)
    await client.read()
    client.type('too late', 'insertText')
    await client.send()
    expect(state.draft).toBe('')
    expect(state.unsent).toEqual({ question: 'Question 1?', answer: 'too late' })
  })

  it('does not carry an unsaved answer into the next question', async () => {
    const { state, client } = server(asking(turn(1)), asking(turn(1, 'from another tab'), turn(2)))
    await client.read()
    client.type('half typed', 'insertText')
    await client.read()
    expect(state.draft).toBe('')
    expect(state.unsent).toEqual({ question: 'Question 1?', answer: 'half typed' })
  })

  it('sends once while a send is on its way, and nothing blank or too long', async () => {
    const { client, sent } = server(asking(turn(1)), asking(turn(1, 'x'), turn(2)))
    await client.read()
    client.type('   ', 'insertText')
    await client.send()
    client.type('x'.repeat(4001), 'insertText')
    await client.send()
    expect(sent).toHaveLength(1)
    client.type('x', 'insertText')
    await Promise.all([client.send(), client.send()])
    expect(sent).toHaveLength(2)
  })
})

describe('starting and ending', () => {
  it('starts, ends, and says when each did not happen', async () => {
    const down = new Error('down')
    const unlocked = view({ state: 'unlocked', startBy: '2026-12-25T10:15:00.000Z' })
    const { state, client, sent } = server(unlocked, down, down, asking(turn(1)), down, down, view({ past: [log([turn(1)], true)] }))
    await client.read()
    await client.start()
    expect(state.error).toBe('The interview did not start. Try again.')
    await client.start()
    expect(state.view?.state).toBe('in_progress')
    await client.end()
    expect(state.error).toBe('The interview did not end. Try again.')
    await client.end()
    expect(sent.at(-1)).toEqual({ action: 'end', interviewId: 'i1' })
    expect(state.view?.current).toBeNull()
  })

  it('says when the page could not be opened', async () => {
    const { state, client } = server(new Error('down'))
    await client.read()
    expect(state.view).toBeNull()
    expect(state.error).toBe('The interview could not be opened.')
  })

  it('ignores a slow read that answers after a newer reply', async () => {
    let release!: (value: StudentInterviewView) => void
    const slow = new Promise<StudentInterviewView>((resolve) => { release = resolve })
    const state = emptyInterviewState()
    const replies = [Promise.resolve(asking(turn(1))), slow, Promise.resolve(asking(turn(1, 'x'), turn(2)))]
    const client = createInterviewClient(state, () => replies.shift()!)
    await client.read()
    const late = client.read()
    client.type('x', 'insertText')
    await client.send()
    release(asking(turn(1)))
    await late
    expect(openQuestion(state.view)?.number).toBe(2)
  })
})

describe('the Teacher', () => {
  it('is paused only while an Interview is in progress', () => {
    expect(teacherPaused(asking(turn(1)))).toBe(true)
    for (const state of ['locked', 'unlocked', 'missed'] as const) expect(teacherPaused(view({ state }))).toBe(false)
    expect(teacherPaused(null)).toBe(false)
  })
})

it('keeps an answer that was stored when a read sent after it came back first', async () => {
  const state = emptyInterviewState()
  const stored = asking(turn(1, 'A loop repeats.'), turn(2))
  let reply = (_: StudentInterviewView) => {}
  let reads = 0
  const client = createInterviewClient(state, (body) => {
    if (body.action === 'answer') return new Promise((resolve) => { reply = resolve })
    reads += 1
    return Promise.resolve(reads < 3 ? asking(turn(1)) : stored)
  })
  await client.read()
  client.type('A loop repeats.', 'insertText')
  const sending = client.send()
  await client.read()
  reply(stored)
  await sending
  expect(state.error).toBe('')
  expect(openQuestion(state.view)?.number).toBe(2)
  expect(state.unsent).toBeNull()
})
