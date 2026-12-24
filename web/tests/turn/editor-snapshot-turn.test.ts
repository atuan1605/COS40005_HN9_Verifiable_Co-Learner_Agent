import { describe, expect, it } from 'vitest'
import { createMemoryActivityLog } from '../../server/activity-recorder'
import { createFakeAgents } from '../support/fake-agents'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryProfileStore } from '../../server/storage/profile-store'
import { flagOnUnlessOff } from '../../server/turn/turn-environment'
import { handleTurn, type TurnOptions } from '../support/memory-turn'

const student = '6f1b0c1e-1111-4111-8111-111111111111'
const otherStudent = '6f1b0c1e-2222-4222-8222-222222222222'

const snapshot = {
  event: 'editor_snapshot',
  moduleId: 'getting_started',
  exerciseId: 'say_hello',
  hash: '9b2f7c41',
}

function setup(observation = true) {
  const activity = createMemoryActivityLog(() => new Date('2026-12-03T08:00:00Z'))
  const profile = createMemoryProfileStore({
    [student]: { displayName: 'An', studentNumber: 'SWB0002', campus: 'Hanoi', picturePath: null, editorObservation: observation },
    [otherStudent]: { displayName: 'Binh', studentNumber: 'SWB0001', campus: 'Hanoi', picturePath: null, editorObservation: true },
  })
  const agents = createFakeAgents({ proposal: null, text: 'A reply.' })
  const conversation = createMemoryConversationStore({ [student]: 'An', [otherStudent]: 'Binh' })
  const call = (body: unknown, options: TurnOptions = {}) =>
    handleTurn({ sessionStudentId: student, body }, conversation, agents, { activity, profile, ...options })
  return { activity, profile, agents, call }
}

describe('an editor snapshot on the turn route', () => {
  it('writes one activity event with the exercise and hash, never the code, and calls no model', async () => {
    const { activity, agents, call } = setup()
    const state = await call(snapshot)

    expect(state.conversation).toBeDefined()
    expect(activity.events).toEqual([{
      studentId: student,
      courseId: 'intro_python',
      type: 'editor_snapshot',
      payload: { eventId: expect.stringMatching(/^[0-9a-f-]{36}$/), exerciseId: 'say_hello', hash: '9b2f7c41' },
    }])
    expect(agents.exchanges).toEqual([])
  })

  it('refuses every snapshot when the ingestion flag is off', async () => {
    const { activity, agents, call } = setup()
    await call(snapshot, { editorSnapshotsOn: false })
    expect(activity.events).toEqual([])
    expect(agents.exchanges).toEqual([])
  })

  it('refuses a snapshot when the student has observation off', async () => {
    const { activity, agents, call } = setup(false)
    await call(snapshot)
    expect(activity.events).toEqual([])
    expect(agents.exchanges).toEqual([])
  })

  it('refuses an exercise in a module the student has not unlocked', async () => {
    const { activity, agents, call } = setup()
    await call({ ...snapshot, moduleId: 'variables', exerciseId: 'total_cost' })
    expect(activity.events).toEqual([])
    expect(agents.exchanges).toEqual([])
  })

  it('refuses an exercise that is not in the named module', async () => {
    const { activity, agents, call } = setup()
    await call({ ...snapshot, exerciseId: 'total_cost' })
    expect(activity.events).toEqual([])
    expect(agents.exchanges).toEqual([])
  })

  it('refuses a snapshot naming another student', async () => {
    const { activity, agents, call } = setup()
    await call({ ...snapshot, studentId: otherStudent })
    expect(activity.events).toEqual([])
    expect(agents.exchanges).toEqual([])
  })

  it('refuses a hash it has already recorded for the student and exercise', async () => {
    const { activity, agents, call } = setup()
    await call(snapshot)
    await call({ ...snapshot, moduleId: 'getting_started', exerciseId: 'say_hello' })
    expect(activity.events).toHaveLength(1)
    expect(agents.exchanges).toEqual([])
  })

  it('accepts the same hash again for a different exercise', async () => {
    const { activity, call } = setup()
    await call(snapshot)
    await call({ ...snapshot, exerciseId: 'join_words' })
    expect(activity.events.map(event => event.payload.exerciseId)).toEqual(['say_hello', 'join_words'])
  })

  it('refuses a snapshot whose hash is not an eight hex character hash', async () => {
    const { activity, agents, call } = setup()
    await call({ ...snapshot, hash: '' })
    await call({ ...snapshot, hash: 'a'.repeat(65) })
    await call({ ...snapshot, hash: 'print("hello")' })
    expect(activity.events).toEqual([])
    expect(agents.exchanges).toEqual([])
  })
})

describe('the editor snapshot server flag', () => {
  it('is on unless the environment says off', () => {
    expect(flagOnUnlessOff(undefined)).toBe(true)
    expect(flagOnUnlessOff('on')).toBe(true)
    expect(flagOnUnlessOff('off')).toBe(false)
    expect(flagOnUnlessOff('false')).toBe(false)
    expect(flagOnUnlessOff('0')).toBe(false)
  })
})
