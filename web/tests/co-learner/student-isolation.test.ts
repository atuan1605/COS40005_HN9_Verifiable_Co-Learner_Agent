import { describe, expect, it, vi } from 'vitest'
import { createFakeAgents } from '../support/fake-agents'
import { createCoLearner, createMemoryEventQueue, type AnalysisModel } from '../../server/co-learner'
import { courseFromSpec, pythonCourseSpec } from '../../server/course'
import { createFakeSandbox } from '../../server/sandbox'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryCourseStore } from '../../server/storage/course-store'
import { createMemoryDecisionLogStore } from '../../server/storage/decision-log'
import type { MistakeAnalysisRun, MistakeAnalysisStore } from '../../server/storage/mistake-analysis-store'
import { createMemorySubmissionStore } from '../../server/storage/submission-store'
import { createMemoryActivityLog } from '../../server/activity-recorder'
import { streamTurn, type TurnOptions } from '../support/memory-turn'
import { processLearningEvents } from '../support/memory-turn'

// Spec 09 (#543): one student's Learning events, Co-learner runs and conversation never reach
// another student's Teacher context, nor the same student's context in another course. Checked
// on the in-turn path and on the worker path. A hard gate in the Check.
const an = '6f1b0c1e-1111-4111-8111-111111111111'
const binh = '6f1b0c1e-2222-4222-8222-222222222222'
const moduleId = 'getting_started'
const otherCourse = courseFromSpec({ ...pythonCourseSpec, courseId: 'intro_python_b', title: 'Introduction to Python B' })
const failedTest = { name: 'greeting for An', passed: false, expected: 'Hello, An', actual: 'An' }
// Text only An's work produces, so finding it in a context means An's data leaked there.
const anCode = 'print("an_private_code_543")'
// Chat analysis runs only on a message with code in it.
const anMessage = 'an_private_question_543: why is my greeting wrong?\n```python\nprint(Hello)\n```'
const anObservation = 'an_private_observation_543: the greeting omits its opening words.'
const markers = ['an_private_code_543', 'an_private_question_543', 'an_private_observation_543', an]

// Stores shared by every student and both courses, as one Supabase project is in production.
function world() {
  const runs: MistakeAnalysisRun[] = []
  const analysisRuns: MistakeAnalysisStore = {
    async record(run) {
      if (runs.some(row => row.studentId === run.studentId && row.courseId === run.courseId && row.source === run.source && row.evidenceRef === run.evidenceRef)) return 'duplicate'
      runs.push(run)
    },
    async runFor(student, course, source, evidenceRef) {
      const run = runs.find(row => row.studentId === student && row.courseId === course && row.source === source && row.evidenceRef === evidenceRef)
      return run ? { analysis: run.analysis } : null
    },
    // Reads filter on the student and course they are asked for, as the Supabase adapter does; the
    // test shows the turn only ever asks for its own student and course.
    async checkedChat(student, course) {
      return runs.flatMap(run => run.studentId === student && run.courseId === course && run.source === 'student_message' && run.analysis
        ? [{ evidenceRef: run.evidenceRef, moduleId: run.moduleId, exerciseId: run.exerciseId, time: run.evidenceAt, checkedAt: run.startedAt, analysis: run.analysis }]
        : [])
    },
  }
  const analyse = vi.fn<AnalysisModel>(async ({ evidenceRef }) => ({
    output: { mistakes: [{ evidenceRef, errorKind: 'logic', observation: anObservation, confidence: 'high' }], pattern: 'new', suggestedFocus: 'concept' },
    tokens: { input: 10, output: 5 },
  }))
  const submissions = createMemorySubmissionStore()
  const conversation = createMemoryConversationStore({ [an]: 'An', [binh]: 'Binh' })
  const queue = createMemoryEventQueue()
  const afterReply: (() => Promise<void>)[] = []
  const options: TurnOptions = {
    sandbox: createFakeSandbox({ outcome: 'checked', results: [failedTest] }),
    submissions,
    courses: createMemoryCourseStore([courseFromSpec(pythonCourseSpec), otherCourse]),
    analysisRuns,
    decisions: createMemoryDecisionLogStore(),
    activity: createMemoryActivityLog(),
    coLearner: createCoLearner({ analyse, analysisRuns, submissions }),
    deferAfterReply: (work) => { afterReply.push(work) },
    pendingEvidenceWaitMs: 0,
  }
  const agents = createFakeAgents({ proposal: { type: 'explain_mistake', scope: moduleId }, text: 'Check the beginning of the greeting.' })
  const turn = (student: string, body: unknown, extra: Partial<TurnOptions> = {}) =>
    Array.fromAsync(streamTurn({ sessionStudentId: student, body }, conversation, agents, { ...options, ...extra }))
  // An submits failing code and asks about it, then the deferred and queued analysis runs.
  async function anWorks(extra: Partial<TurnOptions>) {
    await turn(an, { event: 'submission', code: anCode, results: [failedTest] }, extra)
    await turn(an, { event: 'message', text: anMessage, clientMessageId: crypto.randomUUID() }, extra)
    for (const work of afterReply.splice(0)) await work()
    const { failed } = await processLearningEvents(
      queue.sent.splice(0).map(event => ({ messageId: event.id, body: event })),
      { store: conversation, options: { ...options, ...extra } },
    )
    expect(failed).toEqual([])
  }
  // Every Teacher context built for the given turn, as JSON.
  async function contextOf(student: string, extra: Partial<TurnOptions> = {}) {
    agents.exchanges.splice(0)
    await turn(student, { event: 'message', text: 'What should I try next?', clientMessageId: crypto.randomUUID() }, extra)
    expect(agents.exchanges.length).toBeGreaterThan(0)
    return JSON.stringify(agents.exchanges.map(exchange => exchange.context))
  }
  return { runs, queue, anWorks, contextOf }
}

const paths = {
  'in the turn': (_queue: ReturnType<typeof createMemoryEventQueue>) => ({}) as Partial<TurnOptions>,
  'on the worker': (queue: ReturnType<typeof createMemoryEventQueue>) => ({ learningEvents: queue }) as Partial<TurnOptions>,
}

describe.each(Object.entries(paths))('student and course isolation, analysed %s', (_, path) => {
  it('keeps one student\'s work out of another student\'s Teacher context', async () => {
    const shared = world()
    await shared.anWorks(path(shared.queue))
    // An's own context sees the analysis, so its absence for Binh is isolation, not a missing run.
    expect(shared.runs.map(run => run.studentId)).toContain(an)
    const anContext = await shared.contextOf(an, path(shared.queue))
    expect(anContext).toContain('an_private_observation_543')
    expect(anContext).toContain('an_private_question_543')

    const binhContext = await shared.contextOf(binh, path(shared.queue))
    for (const marker of markers) expect(binhContext).not.toContain(marker)
  })

  it('keeps a student\'s Co-learner runs in one course out of their Teacher context in another', async () => {
    const shared = world()
    const elsewhere = { ...path(shared.queue), courseId: otherCourse.id }
    await shared.anWorks(elsewhere)
    expect(shared.runs.map(run => run.courseId)).toEqual(expect.arrayContaining([otherCourse.id]))

    const context = await shared.contextOf(an, path(shared.queue))
    expect(context).not.toContain('an_private_observation_543')
  })
})
