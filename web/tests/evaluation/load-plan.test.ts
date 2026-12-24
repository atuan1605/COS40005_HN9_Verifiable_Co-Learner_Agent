import { describe, expect, it } from 'vitest'
import { planLoadEvents, type LoadSource } from '../../benchmark/load/plan'

const student = '11111111-1111-4111-8111-111111111111'
const sources: LoadSource[] = [
  { kind: 'evidence', studentId: student, courseId: 'python', moduleId: 'm1', exerciseId: 'e1', evidenceRef: 'sub-1', createdAt: '2026-12-01T00:00:01.000Z' },
  { kind: 'message', studentId: student, courseId: 'python', moduleId: 'm1', exerciseId: 'e1', evidenceRef: 'msg-1', createdAt: '2026-12-01T00:00:02.000Z' },
  { kind: 'evidence', studentId: student, courseId: 'python', moduleId: 'm2', exerciseId: 'e2', evidenceRef: 'sub-2', createdAt: '2026-12-01T00:00:03.000Z' },
]

describe('planLoadEvents', () => {
  it('sends every source the given number of times, as separate sends of the same evidence', () => {
    const events = planLoadEvents(sources, { copies: 3, seed: 7, now: new Date('2026-12-04T00:00:00Z') })
    expect(events).toHaveLength(9)
    const byRef = Object.groupBy(events, event => event.evidenceRef)
    expect(Object.keys(byRef).sort()).toEqual(['msg-1', 'sub-1', 'sub-2'])
    for (const copies of Object.values(byRef)) {
      expect(copies).toHaveLength(3)
      // Each copy is its own event and turn; the run store's evidence key refuses the repeats.
      expect(new Set(copies!.map(event => event.id)).size).toBe(3)
      expect(new Set(copies!.map(event => event.turnId)).size).toBe(3)
    }
  })

  it('delivers the events out of the order the work happened, the same way for the same seed', () => {
    const now = new Date('2026-12-04T00:00:00Z')
    const many = Array.from({ length: 12 }, (_, index) => ({ ...sources[0]!, evidenceRef: `sub-${index}` }))
    const events = planLoadEvents(many, { copies: 1, seed: 7, now })
    const order = events.map(event => event.evidenceRef)
    expect(order).not.toEqual(many.map(source => source.evidenceRef))
    expect([...order].sort()).toEqual(many.map(source => source.evidenceRef).sort())
    expect(planLoadEvents(many, { copies: 1, seed: 7, now }).map(event => event.evidenceRef)).toEqual(order)
  })

  it('queues references only, never message or code text', () => {
    const [event] = planLoadEvents([sources[1]!], { copies: 1, seed: 1, now: new Date('2026-12-04T00:00:00Z') })
    expect(Object.keys(event!).sort()).toEqual(['courseId', 'createdAt', 'evidenceRef', 'exerciseId', 'id', 'kind', 'moduleId', 'schemaVersion', 'stateVersion', 'studentId', 'turnId'])
  })
})
