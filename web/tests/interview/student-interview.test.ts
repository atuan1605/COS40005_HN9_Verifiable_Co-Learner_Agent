import { describe, expect, it, vi } from 'vitest'
import type { InterviewRequest } from '../../shared/interview'
import { pythonCourse } from '../../server/course'
import { createInterviewerWork, handleStudentInterview } from '../../server/interview'
import type { AskedQuestion, Interviewer, WrittenAnalysis } from '../../server/interviewer'
import { createMemoryCourseStore } from '../../server/storage/course-store'
import { createMemoryDecisionLogStore } from '../../server/storage/decision-log'
import { createMemoryInterviewStore } from '../../server/storage/memory-interview-store'
import { createMemoryDailyPlanStore } from '../../server/storage/daily-plan-store'
import { hanoiCalendarDay } from '../../server/turn/student-turn'
import { createMemorySubmissionStore } from '../../server/storage/submission-store'
import { createMemoryEvidenceStore, createMemoryMasteryStore, createMemoryUnlockStore } from '../../server/student-model'

const an = 'a11a11a1-1111-4111-8111-111111111111'
const binh = 'b22b22b2-2222-4222-8222-222222222222'
const analysis = { summary: 'Explains print.', topics: [], unclear: [], followUps: ['Why print?'] }
const allow = { ruleId: 'interview_course_module', passed: true, reasonCode: 'module_in_course' }

function asked(number: number): AskedQuestion {
  return {
    question: `Question number ${number}?`,
    moduleId: 'getting_started',
    notYetStudied: false,
    prepared: false,
    rulings: [{ source: 'model', decision: 'allow', checks: [allow] }],
    tokens: { input: 100, output: 10 },
  }
}

function setup({ questionCount = 3 } = {}) {
  let now = new Date('2026-12-26T10:00:00.000Z')
  const clock = () => now
  const interviews = createMemoryInterviewStore({ now: clock, questionCount })
  const decisions = createMemoryDecisionLogStore()
  const submissions = createMemorySubmissionStore()
  const mastery = createMemoryMasteryStore()
  const evidence = createMemoryEvidenceStore()
  const unlocks = createMemoryUnlockStore()
  const plans = createMemoryDailyPlanStore()
  const interviewer = {
    askQuestion: vi.fn<Interviewer['askQuestion']>(async input => asked(input.number)),
    writeAnalysis: vi.fn<Interviewer['writeAnalysis']>(async (): Promise<WrittenAnalysis> => ({
      analysis,
      rulings: [{ source: 'model', decision: 'trim', checks: [{ ruleId: 'interview_analysis_statements', passed: false, reasonCode: 'statements_trimmed' }] }],
      tokens: { input: 500, output: 50 },
    })),
  }
  const work = createInterviewerWork({
    courses: createMemoryCourseStore(),
    courseId: 'intro_python',
    submissions,
    mastery,
    evidence,
    unlocks,
    interviews,
    decisions,
    interviewer: async () => interviewer,
    codeVersion: 'abc123',
    now: clock,
  })
  const deferred: (() => Promise<void>)[] = []
  const call = (body: InterviewRequest | unknown, studentId: string | null = an) => handleStudentInterview({
    sessionStudentId: studentId,
    body,
    interviews,
    ask: work.ask,
    analysis: { write: work.write, defer: job => deferred.push(job) },
    now: clock,
  })
  const unlock = (studentId = an) => interviews.unlock([studentId], new Date(now.getTime() + 15 * 60_000).toISOString())
  async function start(studentId = an) {
    await unlock(studentId)
    return call({ action: 'start' }, studentId)
  }
  const answer = (interviewId: string, number: number, text = 'It shows text.', studentId = an) =>
    call({ action: 'answer', interviewId, number, answer: text, pasted: false }, studentId)
  return {
    interviews, decisions, mastery, evidence, unlocks, dailyPlans: plans, interviewer, call, unlock, start, answer,
    async runDeferred() {
      while (deferred.length) await deferred.shift()!()
    },
    later(seconds: number) {
      now = new Date(now.getTime() + seconds * 1000)
    },
  }
}

describe('the student\'s Interview', () => {
  it('needs a signed-in student', async () => {
    await expect(setup().call({ action: 'read' }, null)).rejects.toMatchObject({ statusCode: 401 })
  })

  it('refuses a request it does not know', async () => {
    await expect(setup().call({ action: 'grade' })).rejects.toMatchObject({ statusCode: 400 })
  })

  it('shows a locked student nothing to answer, and starts nothing', async () => {
    const { call, interviewer } = setup()
    const locked = { state: 'locked', now: '2026-12-26T10:00:00.000Z', startBy: null, questionCount: 3, current: null, past: [] }
    expect(await call({ action: 'read' })).toEqual(locked)
    expect(await call({ action: 'start' })).toEqual(locked)
    expect(interviewer.askQuestion).not.toHaveBeenCalled()
  })

  it('starts with the first question', async () => {
    const view = await setup().start()
    expect(view).toMatchObject({ state: 'in_progress', startBy: null, current: { questionCount: 3, turns: [{ number: 1, question: 'Question number 1?', answer: null }] } })
    expect(view.current!.turns[0]).not.toHaveProperty('moduleId')
  })

  it('gives two starts at once one question', async () => {
    const { unlock, call } = setup()
    await unlock()
    await Promise.all([call({ action: 'start' }), call({ action: 'start' })])
    expect((await call({ action: 'read' })).current!.turns).toHaveLength(1)
  })

  it('stores each answer, trimmed, and asks the next question', async () => {
    const { start, answer } = setup()
    const id = (await start()).current!.id
    const view = await answer(id, 1, '  It shows text.  ')
    expect(view.current!.turns).toMatchObject([{ number: 1, answer: 'It shows text.' }, { number: 2, answer: null }])
  })

  it('refuses an empty answer and one that is too long', async () => {
    const { start, answer } = setup()
    const id = (await start()).current!.id
    await expect(answer(id, 1, '   ')).rejects.toMatchObject({ statusCode: 400 })
    await expect(answer(id, 1, 'x'.repeat(4001))).rejects.toMatchObject({ statusCode: 400 })
    expect((await answer(id, 1, ` ${'x'.repeat(4000)} `)).current!.turns[0]!.answer).toHaveLength(4000)
  })

  it('changes nothing when one answer is sent again', async () => {
    const { start, answer, interviewer } = setup()
    const id = (await start()).current!.id
    await answer(id, 1, 'First.')
    const view = await answer(id, 1, 'Second.')
    expect(view.current!.turns.map(turn => turn.answer)).toEqual(['First.', null])
    expect(interviewer.askQuestion).toHaveBeenCalledTimes(2)
  })

  it('takes an answer to the current question only', async () => {
    const { start, answer } = setup()
    const id = (await start()).current!.id
    await expect(answer(id, 2)).rejects.toMatchObject({ statusCode: 409 })
    await expect(answer(id, 4)).rejects.toMatchObject({ statusCode: 409 })
  })

  it('refuses another student\'s Interview like one that does not exist', async () => {
    const { start, answer, call, unlock } = setup()
    const id = (await start()).current!.id
    await unlock(binh)
    for (const interviewId of [id, '00000000-0000-4000-8000-000000000000']) {
      await expect(answer(interviewId, 1, 'Mine now.', binh)).rejects.toMatchObject({ statusCode: 404, message: 'Interview not found' })
      await expect(call({ action: 'end', interviewId }, binh)).rejects.toMatchObject({ statusCode: 404, message: 'Interview not found' })
    }
    expect(await call({ action: 'read' }, binh)).toMatchObject({ current: null, past: [] })
  })

  it('ends as completed on the last answer and writes the analysis after the reply', async () => {
    const { start, answer, interviews, runDeferred, interviewer } = setup()
    const id = (await start()).current!.id
    await answer(id, 1)
    await answer(id, 2)
    const view = await answer(id, 3)
    expect(view).toMatchObject({ state: 'locked', current: null, past: [{ id, endReason: 'completed' }] })
    expect(interviewer.askQuestion).toHaveBeenCalledTimes(3)
    expect(interviewer.writeAnalysis).not.toHaveBeenCalled()
    await runDeferred()
    expect(await interviews.read(id)).toMatchObject({ analysisStatus: 'ready', analysis })
    // Nothing tells the student that an analysis exists.
    expect(JSON.stringify(view)).not.toMatch(/analysis|summary|moduleId/i)
  })

  it('ends early when the student asks', async () => {
    const { start, answer, call, runDeferred, interviewer } = setup()
    const id = (await start()).current!.id
    await answer(id, 1)
    expect(await call({ action: 'end', interviewId: id })).toMatchObject({ current: null, past: [{ endReason: 'ended_by_student' }] })
    await runDeferred()
    expect(interviewer.writeAnalysis).toHaveBeenCalledTimes(1)
  })

  it('asks a missing question only once the last answer is older than 35 seconds', async () => {
    const { start, answer, call, interviewer, later } = setup()
    interviewer.askQuestion.mockRejectedValueOnce(new Error('down'))
    const started = await start()
    expect(started.current!.turns).toEqual([])
    later(34)
    expect((await call({ action: 'read' })).current!.turns).toEqual([])
    later(1)
    const view = await call({ action: 'read' })
    expect(view.current!.turns).toHaveLength(1)

    interviewer.askQuestion.mockRejectedValueOnce(new Error('down'))
    later(100)
    expect((await answer(view.current!.id, 1)).current!.turns).toHaveLength(1)
    expect((await call({ action: 'read' })).current!.turns).toHaveLength(1)
    later(35)
    expect((await call({ action: 'read' })).current!.turns).toHaveLength(2)
  })

  it('does not store a question that arrives after the Interview was locked', async () => {
    const { start, interviewer, interviews } = setup()
    interviewer.askQuestion.mockImplementationOnce(async () => {
      const [open] = await interviews.forStudents([an])
      await interviews.end(open!.id, 'locked_by_lecturer', '2026-12-26T10:00:01.000Z')
      return asked(1)
    })
    expect(await start()).toMatchObject({ state: 'locked', current: null, past: [{ endReason: 'locked_by_lecturer', turns: [] }] })
  })

  it('ends an Interview a day without an answer and analyses it on the next read', async () => {
    const { start, answer, call, later, runDeferred, interviewer } = setup()
    const id = (await start()).current!.id
    await answer(id, 1)
    later(24 * 3600)
    expect(await call({ action: 'read' })).toMatchObject({ current: null, past: [{ endReason: 'abandoned' }] })
    await runDeferred()
    expect(interviewer.writeAnalysis).toHaveBeenCalledTimes(1)
  })

  it('logs each ruling as the Interviewer\'s, with real unlocks and no mastery, and adds up the tokens', async () => {
    const { start, answer, call, decisions, interviews, runDeferred } = setup()
    const id = (await start()).current!.id
    await answer(id, 1)
    await call({ action: 'end', interviewId: id })
    await runDeferred()
    const rows = (await decisions.list({ studentId: an })).reverse()
    expect(rows.map(row => row.proposedMove)).toEqual(['interview_question', 'interview_question', 'interview_analysis'])
    expect(rows[0]).toMatchObject({
      agent: 'interviewer', outcome: 'ruled', verdict: 'allow', ruledMove: 'interview_question', proposedScope: 'getting_started',
      ruleId: allow.ruleId, reasonCode: allow.reasonCode, ruleChecks: [allow], masteries: [], unlockedModuleIds: ['getting_started'],
      verifyShieldOn: true, masteryThreshold: pythonCourse.masteryThreshold, codeVersion: 'abc123',
    })
    expect(rows[2]).toMatchObject({ verdict: 'trim', ruledMove: 'interview_analysis', reasonCode: 'statements_trimmed' })
    expect(new Set(rows.map(row => row.turnId)).size).toBe(3)
    expect(interviews.usage.get(id)).toEqual({ input: 700, output: 70 })
  })

  it('keeps the question when the decision log fails', async () => {
    const { start, decisions } = setup()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    decisions.append = async () => {
      throw new Error('down')
    }
    expect((await start()).current!.turns).toHaveLength(1)
    vi.restoreAllMocks()
  })

  it('leaves evidence, mastery, unlocks and Daily plans as they were', async () => {
    const { start, answer, evidence, mastery, unlocks, dailyPlans: plans, runDeferred } = setup()
    const id = (await start()).current!.id
    for (const number of [1, 2, 3]) await answer(id, number)
    await runDeferred()
    expect(await evidence.forStudent(an)).toEqual([])
    expect(await mastery.forStudent(an)).toEqual([])
    expect(await unlocks.forStudent(an)).toEqual([])
    expect(await plans.forDay(an, hanoiCalendarDay(new Date('2026-12-26T10:00:00.000Z')))).toBeNull()
  })
})
