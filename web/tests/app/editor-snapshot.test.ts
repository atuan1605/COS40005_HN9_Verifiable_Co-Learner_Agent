import { describe, expect, it } from 'vitest'
import { codeHash, snapshotDue, type SnapshotMemory } from '../../app/drafts/editor-snapshot'

const starter = 'def hello(name):\n    pass\n'
const draft = 'def hello(name):\n    return "Hello, " + name\n'

function memory(): SnapshotMemory {
  return { sentAt: {}, hash: {} }
}

function ask(overrides: Partial<Parameters<typeof snapshotDue>[0]> = {}) {
  return snapshotDue({
    enabled: true,
    now: 5_000,
    exerciseId: 'say_hello',
    editedAt: 0,
    code: draft,
    starterCode: starter,
    memory: memory(),
    ...overrides,
  })
}

describe('the editor snapshot decision', () => {
  it('waits five seconds after the last edit', () => {
    expect(ask({ now: 4_999 })).toEqual({ send: false })
    expect(ask({ now: 5_000 })).toEqual({ send: true, hash: codeHash(draft) })
  })

  it('sends nothing while observation is off', () => {
    expect(ask({ enabled: false, now: 60_000 })).toEqual({ send: false })
  })

  it('never sends the starter code, even after a long pause', () => {
    expect(ask({ code: starter, now: 60_000 })).toEqual({ send: false })
  })

  it('never re-sends code whose hash was the last one sent', () => {
    const sent = memory()
    sent.sentAt.say_hello = 1_000
    sent.hash.say_hello = codeHash(draft)
    expect(ask({ memory: sent, now: 40_000, editedAt: 30_000 })).toEqual({ send: false })
  })

  it('sends at most once every thirty seconds per exercise', () => {
    const sent = memory()
    sent.sentAt.say_hello = 10_000
    sent.hash.say_hello = codeHash('def hello(name):\n    return name\n')
    expect(ask({ memory: sent, now: 39_999, editedAt: 34_999 })).toEqual({ send: false, retryInMs: 1 })
    expect(ask({ memory: sent, now: 40_000, editedAt: 34_999 })).toEqual({ send: true, hash: codeHash(draft) })
  })

  it('keeps the thirty second limit for each exercise apart', () => {
    const sent = memory()
    sent.sentAt.say_hello = 10_000
    sent.hash.say_hello = codeHash(draft)
    expect(ask({ memory: sent, exerciseId: 'join_words', now: 15_000, editedAt: 10_000 }))
      .toEqual({ send: true, hash: codeHash(draft) })
  })
})

describe('the code hash', () => {
  it('is the same for the same code and different for different code', () => {
    expect(codeHash(draft)).toBe(codeHash(draft))
    expect(codeHash(draft)).not.toBe(codeHash(starter))
    expect(codeHash(draft)).toMatch(/^[0-9a-f]{8}$/)
  })
})
