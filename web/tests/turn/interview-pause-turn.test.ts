import { describe, expect, it, vi } from 'vitest'
import { teacherPausedReason } from '../../shared/interview'
import { createMemoryActivityLog } from '../../server/activity-recorder'
import { createFakeSandbox } from '../../server/sandbox'
import { pythonCourse } from '../../server/course'
import { gatherLearningPattern } from '../../server/learning-pattern/gather'
import { createMemoryDecisionLogStore, type DecisionRecord } from '../../server/storage/decision-log'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryDailyPlanStore } from '../../server/storage/daily-plan-store'
import { hanoiCalendarDay } from '../../server/turn/student-turn'
import { createMemoryInterviewStore } from '../../server/storage/memory-interview-store'
import { createMemorySubmissionStore } from '../../server/storage/submission-store'
import { createMemoryTeacherRunLog } from '../../server/storage/teacher-run-log'
import { createMemoryTurnEnvironment } from '../../server/turn/memory-turn-environment'
import { startTurn } from '../../server/turn/start-turn'
import { createMemoryEvidenceStore } from '../../server/student-model'
import { createFakeAgents } from '../support/fake-agents'
import { handleTurn } from '../support/memory-turn'

const studentId = '6f1b0c1e-1111-4111-8111-111111111111'
const place = { moduleId: 'getting_started', exerciseId: 'say_hello' }

async function setup({ interviewing = true, idleHours = 0 } = {}) {
  let now = new Date()
  const interviews = createMemoryInterviewStore({ now: () => now })
  if (interviewing) {
    now = new Date(Date.now() - idleHours * 3_600_000)
    await interviews.unlock([studentId], new Date(now.getTime() + 60_000).toISOString())
    await interviews.start(studentId)
    now = new Date()
  }
  const conversations = createMemoryConversationStore({ [studentId]: 'An' })
  const agents = createFakeAgents({ proposal: { type: 'explain_concept', scope: 'getting_started' }, text: 'Look at the greeting.' })
  const options = {
    interviews,
    evidence: createMemoryEvidenceStore(),
    submissions: createMemorySubmissionStore(),
    activity: createMemoryActivityLog(),
    teacherRuns: createMemoryTeacherRunLog(),
    dailyPlans: createMemoryDailyPlanStore(),
    sandbox: createFakeSandbox({ outcome: 'checked', results: [{ name: 'greeting for An', passed: false, expected: 'Hello, An', actual: 'An' }] }),
  }
  const turn = (body: object) => handleTurn({ sessionStudentId: studentId, body }, conversations, agents, options)
  const environment = createMemoryTurnEnvironment({ ...options, conversations })
  const modelFor = vi.fn(async () => ({ agents, verifyShieldOn: true }))
  const start = (body: object) => startTurn({ sessionStudentId: studentId, body, acceptsStream: true }, { environment, modelFor })
  const messages = () => conversations.messages(studentId, 'getting_started')
  return { ...options, agents, turn, start, modelFor, messages }
}

describe('the Interviewer\'s verdicts in the decision log', () => {
  it('do not push the Teacher\'s out of what the learning pattern reads', async () => {
    const decisions = createMemoryDecisionLogStore()
    const decision: DecisionRecord = {
      time: '2026-12-01T00:00:00.000Z', studentId, turnId: crypto.randomUUID(), agent: 'teacher', outcome: 'ruled',
      proposedMove: 'hint_level_1', proposedScope: 'getting_started', verdict: 'allow', ruledMove: 'hint_level_1',
      ruledScope: 'getting_started', ruleId: 'r', reasonCode: 'R', masteries: [], unlockedModuleIds: [],
      verifyShieldOn: true, masteryThreshold: 0.95, moduleId: 'getting_started',
    }
    await decisions.append(decision)
    for (let count = 0; count < 100; count += 1) {
      await decisions.append({ ...decision, time: '2026-12-02T00:00:00.000Z', agent: 'interviewer', ruledMove: 'interview_question' })
    }
    const pattern = await gatherLearningPattern({ decisions }, studentId, pythonCourse)
    expect(pattern.hintRungs).toEqual([{ moduleId: 'getting_started', rungs: [1] }])
  })
})

describe('a turn while an Interview is open', () => {
  it('does not pause the Teacher when the Interview cannot be read', async () => {
    const turn = await setup()
    turn.interviews.openSince = async () => { throw new Error('no such function') }
    const reported = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(turn.start({ event: 'message', ...place, text: 'How do I print?', clientMessageId: 'm1' })).resolves.toHaveProperty('events')
    reported.mockRestore()
  })

  it.each([
    { event: 'message', ...place, text: 'How do I print?', clientMessageId: 'm1' },
    { event: 'message', ...place, text: '/find print', clientMessageId: 'm2' },
    { event: 'idle' },
    { event: 'daily_plan' },
  ])('refuses $event before anything is stored or a model is built', async (body) => {
    const { start, modelFor, messages, activity } = await setup()
    await expect(start(body)).rejects.toMatchObject({ statusCode: 409, message: teacherPausedReason })
    expect(modelFor).not.toHaveBeenCalled()
    expect(await messages()).toEqual([])
    expect(await activity.forStudent(studentId)).toEqual([])
  })

  it('records a submission and its evidence, and the Teacher says nothing', async () => {
    const { turn, evidence, submissions, teacherRuns, dailyPlans, agents, messages } = await setup()
    const state = await turn({ event: 'submission', ...place, code: 'print(1)', results: [{ name: 'greeting for An', passed: true, expected: 'Hello, An', actual: 'Hello, An' }], attemptId: crypto.randomUUID() })
    expect(state.notice).toBe(teacherPausedReason)
    expect(await evidence.forStudent(studentId)).toHaveLength(1)
    expect(await submissions.forStudent(studentId)).toHaveLength(1)
    expect(agents.exchanges).toEqual([])
    expect(teacherRuns.runs).toEqual([])
    expect(await dailyPlans.forDay(studentId, hanoiCalendarDay(new Date()))).toBeNull()
    expect((await messages()).map(message => message.author)).toEqual(['event'])
  })

  it('records a wrong quiz answer with no Teacher reply', async () => {
    const { turn, agents } = await setup()
    const state = await turn({ event: 'quiz_answer', moduleId: 'getting_started', questionId: 'print-text', choice: 0, firstAnswer: true })
    expect(state.notice).toBe(teacherPausedReason)
    expect(state.workingArea.quiz.some(question => question.result !== null)).toBe(true)
    expect(agents.exchanges).toEqual([])
  })

  it('records a failed Run with no Teacher reply', async () => {
    const { turn, activity, agents } = await setup()
    const state = await turn({ event: 'run_finished', ...place, outcome: 'error', errorType: 'NameError', errorMessage: 'x', eventId: crypto.randomUUID() })
    expect(state.notice).toBe(teacherPausedReason)
    expect((await activity.forStudent(studentId)).map(row => row.type)).toContain('run_finished')
    expect(agents.exchanges).toEqual([])
  })

  it('opens the workspace without the Teacher\'s introduction', async () => {
    const { turn, agents, messages } = await setup()
    expect((await turn({ event: 'open' })).workingArea.moduleId).toBe('getting_started')
    expect(await messages()).toEqual([])
    expect(agents.exchanges).toEqual([])
  })

  it.each([
    { event: 'select_module', moduleId: 'getting_started' },
    { event: 'select_exercise', exerciseId: 'say_hello' },
  ])('still allows $event', async (body) => {
    const { start } = await setup()
    await expect(start(body)).resolves.toHaveProperty('state')
  })

  it('pauses nothing for a student with no open Interview, or one a day without an answer', async () => {
    for (const given of [{ interviewing: false }, { idleHours: 25 }]) {
      const { turn, agents } = await setup(given)
      await turn({ event: 'open' })
      expect(agents.exchanges.length).toBeGreaterThan(0)
    }
  })
})
