import { describe, expect, it } from 'vitest'
import { createConfiguredAgents, type TeacherContext } from '../server/agents'

const scripted = createConfiguredAgents({ provider: 'fake', apiKey: '', baseUrl: '', modelName: '' })

function context(
  plan: Partial<NonNullable<TeacherContext['plan']>> | null,
  weakSpots: TeacherContext['learningPattern']['weakSpots'] = [],
): TeacherContext {
  return {
    moduleId: 'getting_started',
    exercises: [
      { id: 'say_hello', title: 'Say hello' },
      { id: 'join_words', title: 'Join two words' },
    ],
    roadmap: [{ id: 'getting_started', number: 1, name: 'Getting started', part: 'One', state: 'open', current: true }],
    learningPattern: { weakSpots },
    plan: plan && {
      revision: 1,
      agreed: true,
      steps: [{ kind: 'exercise', ref: 'say_hello', title: 'Say hello', done: false, current: true }],
      triggers: [],
      approachAwaitingTry: false,
      ...plan,
    },
  } as unknown as TeacherContext
}

const weakSpot = { moduleId: 'getting_started', count: 2, targets: [{ kind: 'exercise' as const, id: 'say_hello' }], lastSeen: '2026-11-19T10:00:00.000Z' }

describe('the scripted Teacher and a plan that keeps failing', () => {
  it('revises the plan to another exercise once failed submissions are a trigger', async () => {
    const move = await scripted.teacher.propose(context({ triggers: ['failed_submissions'] }))

    expect(move).toEqual({ type: 'revise_plan', steps: [{ kind: 'exercise', ref: 'join_words' }] })
  })

  it('revises onto the review step once repeated mistakes are a trigger', async () => {
    const move = await scripted.teacher.propose(context({ triggers: ['repeated_mistakes'] }))

    expect(move).toEqual({ type: 'revise_plan', steps: [{ kind: 'review_mistakes', ref: '' }] })
  })

  it('keeps explaining when nothing triggers a revision, and while the plan is not agreed', async () => {
    const expected = { type: 'explain_concept', scope: 'getting_started' }

    expect(await scripted.teacher.propose(context({}))).toEqual(expected)
    expect(await scripted.teacher.propose(context({ agreed: false, triggers: ['failed_submissions'] }))).toEqual(expected)
    expect(await scripted.teacher.propose(context(null))).toEqual(expected)
  })

  it('opens a first plan with the review step only when the module is a weak spot', async () => {
    const reviewing = await scripted.teacher.plan(context(null, [weakSpot]))
    expect(reviewing).toMatchObject({
      type: 'propose_plan',
      steps: [
        { kind: 'review_mistakes', ref: '' },
        { kind: 'materials', ref: '' },
        { kind: 'exercise', ref: 'say_hello' },
      ],
    })
    expect(await scripted.teacher.plan(context(null))).toMatchObject({
      type: 'propose_plan',
      steps: [
        { kind: 'materials', ref: '' },
        { kind: 'exercise', ref: 'say_hello' },
      ],
    })
  })
})
