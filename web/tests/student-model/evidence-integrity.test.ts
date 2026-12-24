import { describe, expect, it } from 'vitest'
import { createFakeAgents } from '../support/fake-agents'
import { createMemoryActivityLog } from '../../server/activity-recorder'
import { pythonCourse } from '../../server/course'
import { createFakeSandbox } from '../../server/sandbox'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryDecisionLogStore } from '../../server/storage/decision-log'
import { createMemoryProfileStore } from '../../server/storage/profile-store'
import { createMemoryQuizAnswerStore } from '../../server/storage/quiz-answer-store'
import { createMemoryEvidenceStore, createMemoryMasteryStore, createMemoryUnlockStore } from '../../server/student-model'
import { handleTurn, type TurnOptions } from '../support/memory-turn'

// Spec 09 (#543): verified mastery moves only on verified evidence, and an opted-out student's
// editor content is never stored. Hard gates in the Check.
const student = '6f1b0c1e-1111-4111-8111-111111111111'
const moduleId = 'getting_started'
const exerciseId = pythonCourse.studyModules[0]!.exercises[0]!.id
const passing = [{ name: 'hello', passed: true, expected: 'hi', actual: 'hi' }]
// A draft only this test writes, so finding it anywhere means it was stored.
const draft = 'def secret_draft_543():\n    return "unsaved work"'
const runOutput = 'secret-run-output-543'

function setup(observation: boolean) {
  const conversation = createMemoryConversationStore({ [student]: 'An' })
  const mastery = createMemoryMasteryStore()
  const quizAnswers = createMemoryQuizAnswerStore()
  const evidence = createMemoryEvidenceStore(quizAnswers.observationsForStudent)
  const activity = createMemoryActivityLog(() => new Date('2026-12-04T08:00:00Z'))
  const decisions = createMemoryDecisionLogStore()
  const options: TurnOptions = {
    evidence,
    quizAnswers,
    unlocks: createMemoryUnlockStore(),
    mastery,
    decisions,
    activity,
    profile: createMemoryProfileStore({
      [student]: { displayName: 'An', studentNumber: 'SWB0002', campus: 'Hanoi', picturePath: null, editorObservation: observation },
    }),
    sandbox: createFakeSandbox({ outcome: 'checked', results: passing }),
  }
  const agents = createFakeAgents({ proposal: { type: 'explain_concept', scope: moduleId }, text: 'Try printing the greeting.' })
  const turn = (body: unknown) => handleTurn({ sessionStudentId: student, body }, conversation, agents, options)
  // Everything the turn wrote that the student's record keeps.
  const stored = async () => JSON.stringify({
    messages: await conversation.messages(student, moduleId),
    activity: activity.events,
    decisions: await decisions.list(),
    evidence: await evidence.forStudent(student),
    mastery: await mastery.forStudent(student),
  })
  return { turn, mastery, evidence, stored }
}

// A browser Run that failed, and a chat message carrying the editor draft and that Run's output.
const draftAndRun = [
  { event: 'run_finished', moduleId, exerciseId, eventId: '0a0a0a0a-0000-4000-8000-000000000543', outcome: 'error', errorType: 'NameError', errorMessage: 'name is not defined' },
  { event: 'message', text: 'Why does my code fail?', clientMessageId: '0b0b0b0b-0000-4000-8000-000000000543', draft, run: { stdout: runOutput, stderr: 'NameError', error: { message: 'name is not defined', line: 2 } } },
]

describe('evidence integrity', () => {
  it('leaves verified mastery and the evidence ledger unchanged after a draft and a browser Run', async () => {
    const { turn, mastery, evidence } = setup(true)
    await turn({ event: 'open' })
    await turn({ event: 'submission', code: 'print("hi")', results: passing })
    const verified = await mastery.forStudent(student)
    const ledger = await evidence.forStudent(student)
    expect(verified.find(row => row.moduleId === moduleId)!.passedExercise).toBe(true)

    for (const body of draftAndRun) await turn(body)

    expect(await mastery.forStudent(student)).toEqual(verified)
    expect(await evidence.forStudent(student)).toEqual(ledger)
  })
})

describe('editor observation opt-out', () => {
  it('stores none of an opted-out student\'s draft or Run output', async () => {
    const { turn, stored } = setup(false)
    await turn({ event: 'open' })
    for (const body of draftAndRun) await turn(body)
    await turn({ event: 'editor_snapshot', moduleId, exerciseId, hash: '9b2f7c41' })

    const record = await stored()
    expect(record).toContain('Why does my code fail?')
    expect(record).not.toContain('secret_draft_543')
    expect(record).not.toContain(runOutput)
    expect(record).not.toContain('9b2f7c41')
  })
})
