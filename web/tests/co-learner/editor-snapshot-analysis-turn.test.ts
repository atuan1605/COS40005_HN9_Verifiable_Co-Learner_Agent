import { expect, it, vi } from 'vitest'
import { createMemoryActivityLog } from '../../server/activity-recorder'
import { createCoLearner, type AnalysisModel } from '../../server/co-learner'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import type { MistakeAnalysisRun, MistakeAnalysisStore, MistakeRecordRow } from '../../server/storage/mistake-analysis-store'
import { createMemoryProfileStore } from '../../server/storage/profile-store'
import { handleTurn, type TurnOptions } from '../support/memory-turn'
import { createFakeAgents } from '../support/fake-agents'

const student = '6f1b0c1e-1111-4111-8111-111111111111'
const code = 'def hello(name):\n    return Hello, name'

function recordingStore() {
  const runs: MistakeAnalysisRun[] = []
  const records: MistakeRecordRow[] = []
  const store: MistakeAnalysisStore = {
    async record(run) {
      runs.push(run)
      if (!run.analysis) return
      for (const mistake of run.analysis.mistakes) {
        records.push({
          id: crypto.randomUUID(), studentId: run.studentId, courseId: run.courseId, source: run.source,
          moduleId: run.moduleId, exerciseId: run.exerciseId, questionId: run.questionId ?? null,
          evidenceRef: run.evidenceRef, errorKind: mistake.errorKind, recordedAt: new Date().toISOString(),
        })
      }
    },
    async mistakeRecords(studentId, courseId) {
      return records.filter(record => record.studentId === studentId && record.courseId === courseId)
    },
  }
  return { store, runs, records }
}

function setup(analyse: AnalysisModel, observation = true) {
  const activity = createMemoryActivityLog(() => new Date('2026-12-03T08:00:00Z'))
  const profile = createMemoryProfileStore({
    [student]: { displayName: 'An', studentNumber: 'SWB0002', campus: 'Hanoi', picturePath: null, editorObservation: observation },
  })
  const agents = createFakeAgents({ proposal: null, text: 'A reply.' })
  const conversation = createMemoryConversationStore({ [student]: 'An' })
  const analysis = recordingStore()
  const afterReply: (() => Promise<void>)[] = []
  const coLearner = createCoLearner({ analyse, analysisRuns: analysis.store })
  const call = (body: unknown, options: TurnOptions = {}) => handleTurn({ sessionStudentId: student, body }, conversation, agents, {
    activity,
    profile,
    coLearner,
    analysisRuns: analysis.store,
    dailyTurns: { take: async () => true },
    coLearnerAllowance: { take: async () => true },
    deferAfterReply: work => { afterReply.push(work) },
    ...options,
  })
  return { activity, profile, agents, afterReply, ...analysis, call }
}

const snapshot = (hash: string) => ({
  event: 'editor_snapshot', moduleId: 'getting_started', exerciseId: 'say_hello', hash, code,
})

function observing(observation: string) {
  return vi.fn<AnalysisModel>(async ({ evidenceRef }) => ({
    output: {
      mistakes: [{ evidenceRef, errorKind: 'logic', observation, confidence: 'high' }],
      pattern: 'new', suggestedFocus: 'concept',
    },
    tokens: { input: 40, output: 15 },
  }))
}

it('writes provisional Mistake records for an accepted snapshot and hands them to the next turn', async () => {
  const analyse = observing('The greeting leaves the name outside the text.')
  const turn = setup(analyse)
  const baseline = await turn.call({ event: 'message', text: 'Hello Teacher' })
  const baselineLearning = turn.agents.exchanges[0]?.context.learning
  const baselineProgress = baseline.progress

  await turn.call(snapshot('9b2f7c41'))
  await turn.afterReply[0]!()
  await turn.call(snapshot('a1b2c3d4'))
  await turn.afterReply[1]!()

  const snapshots = turn.activity.events.filter(event => event.type === 'editor_snapshot')
  const eventIds = snapshots.map(event => event.payload.eventId)
  expect(eventIds.every(value => typeof value === 'string' && value.length > 0)).toBe(true)
  expect(snapshots.map(event => event.payload)).toEqual([
    expect.objectContaining({ exerciseId: 'say_hello', hash: '9b2f7c41', eventId: eventIds[0] }),
    expect.objectContaining({ exerciseId: 'say_hello', hash: 'a1b2c3d4', eventId: eventIds[1] }),
  ])
  expect(JSON.stringify(turn.activity.events)).not.toContain('Hello, name')
  expect(snapshots.every(event => !('code' in event.payload))).toBe(true)

  expect(turn.runs).toHaveLength(2)
  expect(turn.runs.map(run => [run.source, run.exerciseId, run.evidenceRef])).toEqual([
    ['snapshot', 'say_hello', eventIds[0]],
    ['snapshot', 'say_hello', eventIds[1]],
  ])
  expect(turn.records.map(record => [record.source, record.evidenceRef])).toEqual([
    ['snapshot', eventIds[0]],
    ['snapshot', eventIds[1]],
  ])

  const after = await turn.call({ event: 'message', text: 'Hello again' })
  const learning = turn.agents.exchanges[1]?.context.learning
  expect(learning.recurringMistakes).toHaveLength(1)
  expect(learning.recurringMistakes[0]).toEqual(expect.objectContaining({
    moduleId: 'getting_started',
    kind: 'logic',
    standing: 'provisional',
    recordRefs: expect.arrayContaining(turn.records.map(record => record.id)),
    targets: [{ kind: 'exercise', id: 'say_hello' }],
  }))
  expect(learning.recurringMistakes[0].recordRefs).toHaveLength(2)
  expect(learning.learningPattern.weakSpots).toEqual(baselineLearning?.learningPattern.weakSpots)
  expect(learning.weakSpotFailures).toEqual(baselineLearning?.weakSpotFailures)
  expect(after.progress).toEqual(baselineProgress)
})

it('writes no Mistake record when the VerifyShield blocks the analysis', async () => {
  const analyse = vi.fn<AnalysisModel>(async () => ({
    output: { mistakes: [], pattern: null, suggestedFocus: 'none' },
    tokens: { input: 12, output: 2 },
  }))
  const turn = setup(analyse)
  await turn.call(snapshot('9b2f7c41'))
  await turn.afterReply[0]!()
  expect(turn.activity.events).toHaveLength(1)
  expect(turn.runs).toEqual([expect.objectContaining({ source: 'snapshot', outcome: 'blocked', analysis: null })])
  expect(turn.records).toEqual([])
})

it('writes no Mistake record when the analysis times out', async () => {
  vi.useFakeTimers()
  try {
    const analyse = vi.fn<AnalysisModel>(() => new Promise(() => {}))
    const turn = setup(analyse)
    await turn.call(snapshot('9b2f7c41'))
    const background = turn.afterReply[0]!()
    await vi.advanceTimersByTimeAsync(5_000)
    await background
    expect(turn.runs).toEqual([expect.objectContaining({ source: 'snapshot', outcome: 'timeout', analysis: null })])
    expect(turn.records).toEqual([])
  }
  finally {
    vi.useRealTimers()
  }
})

it('records the snapshot but calls no model when the Co-learner allowance is used up', async () => {
  const analyse = observing('The greeting leaves the name outside the text.')
  const turn = setup(analyse)
  await turn.call(snapshot('9b2f7c41'), { coLearnerAllowance: { take: async () => false } })
  expect(turn.activity.events).toHaveLength(1)
  await turn.afterReply[0]!()
  expect(analyse).not.toHaveBeenCalled()
  expect(turn.runs).toEqual([])
  expect(turn.records).toEqual([])
})

it('records and analyses nothing when the student turned observation off', async () => {
  const analyse = observing('The greeting leaves the name outside the text.')
  const turn = setup(analyse, false)
  await turn.call(snapshot('9b2f7c41'))
  expect(turn.activity.events).toEqual([])
  expect(turn.afterReply).toEqual([])
  expect(analyse).not.toHaveBeenCalled()
})
