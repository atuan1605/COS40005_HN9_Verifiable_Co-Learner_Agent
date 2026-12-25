import { describe, expect, it } from 'vitest'
import { handleStaffAccess } from '../../server/admin/staff-access'
import { createMemoryCourseStore } from '../../server/storage/course-store'
import { createMemorySubmissionStore } from '../../server/storage/submission-store'
import { createMemoryStaffAccessLog } from '../../server/storage/staff-access-log'
import { createMemoryStaffReviewStore, type MemoryStaffReviewData, type StaffReviewStudent, type StoredCoLearnerRun, type StoredMistakeRecord } from '../../server/storage/staff-review-store'
import { pythonCourse } from '../../server/course'
import { createMemoryEvidenceStore, estimateMastery, learningParameters, masteryParametersFor, type EvidenceStore, type TimedObservation } from '../../server/student-model'
import { handleKnowledgeTracing, handleStaffConversation, handleStaffReview } from '../../server/staff-review'
import type { LearningPlan } from '../../server/learning-plan'
import { createMemoryDecisionLogStore, type DecisionRecord } from '../../server/storage/decision-log'
import type { ReviewEvent, ReviewMessage } from '../../shared/staff-review'
import { createMemoryQuizAnswerStore } from '../../server/storage/quiz-answer-store'
import { createMemoryActivityLog } from '../../server/activity-recorder'

const adminEmails = 'owner@example.com'
const lecturerEmails = 'lecturer@example.com, other@example.com'
const an: StaffReviewStudent = { id: 'an-id', displayName: 'An', studentNumber: 'SWB0001', campus: 'Hanoi', email: 'an@example.com' }
const binh: StaffReviewStudent = { id: 'binh-id', displayName: 'Bình', studentNumber: 'SWB0002', campus: null, email: 'binh@example.com' }

const plans: LearningPlan[] = [
  { moduleId: 'loops', revision: 1, steps: [{ kind: 'materials', ref: '' }, { kind: 'quiz', ref: 'gone' }], currentStep: 0, agreedAt: null, createdAt: '2026-11-19T07:00:00Z', trigger: null, decisionTurnId: null },
  { moduleId: 'loops', revision: 2, steps: [{ kind: 'materials', ref: '' }, { kind: 'quiz', ref: 'gone' }], currentStep: 1, agreedAt: '2026-11-19T07:05:00Z', createdAt: '2026-11-19T07:05:00Z', trigger: null, decisionTurnId: null },
]

const events: ReviewEvent[] = [
  { id: 1, type: 'pasted', time: '2026-11-19T08:00:00Z', payload: { exerciseId: 'sum', characters: 400 } },
  { id: 2, type: 'submitted', time: '2026-11-19T08:01:00Z', payload: { moduleId: 'loops', exerciseId: 'sum', testsPassed: 3, testsTotal: 3 } },
]

function setup(extra: Partial<MemoryStaffReviewData> = {}) {
  const store = createMemoryStaffReviewStore({
    students: [an, binh],
    courses: [
      { id: 'intro_python', ownerEmail: 'lecturer@example.com', enrolled: ['an-id'] },
      { id: 'other_course', ownerEmail: 'other@example.com', enrolled: ['binh-id'] },
    ],
    activity: { 'an-id': events },
    // A complete picture: every module of the course has a stored row.
    masteries: {
      'an-id': pythonCourse.modules.map(module => module.id === 'getting_started'
        ? { moduleId: module.id, mastery: 0.97, passedExercise: true, everMastered: true }
        : { moduleId: module.id, mastery: module.id === 'variables' ? 0.4 : 0, passedExercise: false, everMastered: false }),
    },
    learningPlans: { 'an-id': plans },
    conversations: {
      'an-id': [{ moduleId: 'loops', messages: [{ id: 'm1', sequence: 1, author: 'student', text: 'hi', exerciseId: 'sum', time: null }] }],
    },
    ...extra,
    submissions: {
      'an-id': [{
        id: 's1',
        moduleId: 'loops',
        exerciseId: 'sum',
        code: 'print(1)',
        results: [{ name: 't', passed: true, expected: '1', actual: '1' }],
        outcome: 'passed',
        message: null,
        time: '2026-11-19T08:01:00Z',
      }],
    },
  })
  const accessLog = createMemoryStaffAccessLog({ 'an-id': 'SWB0001', 'binh-id': 'SWB0002' })
  const submissions = createMemorySubmissionStore()
  return { store, accessLog, submissions }
}

function reading(submissions: ReturnType<typeof createMemorySubmissionStore>) {
  return { courses: createMemoryCourseStore(), patternSources: () => ({ submissions }) }
}

function open(email: string | null, studentNumber: string, parts = setup()) {
  return {
    parts,
    result: handleStaffReview({ email, adminEmails, lecturerEmails, studentNumber, store: parts.store, accessLog: parts.accessLog, ...reading(parts.submissions) }),
  }
}

describe('staff review handler', () => {
  it('lets a lecturer open a student enrolled in their course, with the work, the conversation and the signals', async () => {
    const { result, parts } = open('lecturer@example.com', 'SWB0001')

    const review = await result

    expect(review.student).toEqual({ displayName: 'An', studentNumber: 'SWB0001', campus: 'Hanoi', email: 'an@example.com' })
    expect(review.courseId).toBe('intro_python')
    expect(review.activity.map(event => event.id)).toEqual([2, 1])
    expect(review.submissions.map(submission => submission.code)).toEqual(['print(1)'])
    expect(review.conversations.map(conversation => conversation.moduleId)).toEqual(['loops'])
    expect(review.signals.map(signal => signal.kind)).toEqual(['large_paste_then_pass', 'pass_without_run'])
    expect(parts.accessLog.rows).toHaveLength(1)
  })

  it('refuses a lecturer for a student outside their courses, and reads and logs nothing', async () => {
    const { result, parts } = open('lecturer@example.com', 'SWB0002')

    await expect(result).rejects.toMatchObject({ statusCode: 403 })
    expect(parts.accessLog.rows).toEqual([])
  })

  it('refuses a lecturer who asks for a student number that does not exist the same way', async () => {
    const { result } = open('lecturer@example.com', 'SWB9999')

    await expect(result).rejects.toMatchObject({ statusCode: 403 })
  })

  it('lets an administrator open any student', async () => {
    const { result, parts } = open('owner@example.com', 'SWB0002')

    const review = await result

    expect(review.student.studentNumber).toBe('SWB0002')
    expect(parts.accessLog.rows).toHaveLength(0)
  })

  it('tells an administrator a student number does not exist', async () => {
    const { result } = open('owner@example.com', 'SWB9999')

    await expect(result).rejects.toMatchObject({ statusCode: 404 })
  })

  it.each([
    { email: null, statusCode: 401 },
    { email: 'an@example.com', statusCode: 403 },
  ])('refuses $email with $statusCode and logs nothing', async ({ email, statusCode }) => {
    const { result, parts } = open(email, 'SWB0001')

    await expect(result).rejects.toMatchObject({ statusCode })
    expect(parts.accessLog.rows).toEqual([])
  })

  it('writes who, which student, what and when on every lecturer opening, and never the owner', async () => {
    const parts = setup()

    await open('lecturer@example.com', 'SWB0001', parts).result
    await open('owner@example.com', 'SWB0001', parts).result

    expect(parts.accessLog.rows).toMatchObject([
      { actorEmail: 'lecturer@example.com', actorRole: 'lecturer', studentId: 'an-id', courseId: 'intro_python', opened: 'student_review' },
    ])
    expect(parts.accessLog.rows.every(row => !Number.isNaN(Date.parse(row.time)))).toBe(true)
  })

  it('does not hand over the records when the log cannot be written', async () => {
    const parts = setup()
    const failing = { ...parts.accessLog, record: async () => { throw new Error('log down') } }

    await expect(handleStaffReview({
      email: 'lecturer@example.com',
      adminEmails,
      lecturerEmails,
      studentNumber: 'SWB0001',
      store: parts.store,
      accessLog: failing,
      ...reading(parts.submissions),
    })).rejects.toThrow('log down')
  })

  it('shows no check-ins for a student who was never checked in on', async () => {
    const review = await open('lecturer@example.com', 'SWB0001').result

    expect(review.checkIns).toEqual({ delivered: 0, silent: 0, stale: 0, useful: 0, usefulnessRate: 0 })
  })

  it('reports delivered, silent and stale check-ins and the usefulness rate', async () => {
    const checkedIn: ReviewEvent[] = [
      { id: 11, type: 'idle_check_in', time: '2026-11-19T08:00:00Z', payload: { moduleId: 'loops', exerciseId: 'sum', outcome: 'delivered' } },
      { id: 12, type: 'run_finished', time: '2026-11-19T08:05:00Z', payload: { moduleId: 'loops', exerciseId: 'sum', outcome: 'error' } },
      { id: 13, type: 'idle_check_in', time: '2026-11-19T09:00:00Z', payload: { moduleId: 'loops', exerciseId: 'sum', outcome: 'silent' } },
      { id: 14, type: 'idle_check_in', time: '2026-11-19T10:00:00Z', payload: { moduleId: 'loops', exerciseId: 'sum', outcome: 'stale' } },
    ]

    const review = await open('lecturer@example.com', 'SWB0001', setup({ activity: { 'an-id': checkedIn } })).result

    expect(review.checkIns).toEqual({ delivered: 1, silent: 1, stale: 1, useful: 1, usefulnessRate: 1 })
  })

  it('works the signals out on each opening and stores nothing of them', async () => {
    const parts = setup()

    const first = await open('lecturer@example.com', 'SWB0001', parts).result
    const second = await open('lecturer@example.com', 'SWB0001', parts).result

    expect(second.signals).toEqual(first.signals)
    expect(await parts.store.activity('an-id', 'intro_python')).toEqual(events)
  })
})

const said = (sequence: number, author: ReviewMessage['author'], text: string, time: string | null): ReviewMessage =>
  ({ id: `m${sequence}-${text}`, sequence, author, text, exerciseId: 'sum', time })

// Stored out of order, so the handlers have to do the ordering.
const talked: MemoryStaffReviewData['conversations'] = {
  'an-id': [
    { moduleId: 'variables', messages: [said(1, 'student', 'what is a name', '2026-11-18T09:00:00Z')] },
    { moduleId: 'loops', messages: [
      said(3, 'teacher', 'Try a for loop', '2026-11-19T09:02:00Z'),
      said(1, 'student', 'I am stuck', '2026-11-19T09:00:00Z'),
      said(2, 'teacher', 'Where?', '2026-11-19T09:01:00Z'),
      said(4, 'event', '3 of 3 tests passed', null),
    ] },
  ],
}

describe('the conversations a review lists', () => {
  it('summarises each module\'s conversation, newest first, with no message bodies', async () => {
    const review = await open('lecturer@example.com', 'SWB0001', setup({ conversations: talked })).result

    expect(review.conversations).toEqual([
      { moduleId: 'loops', moduleName: 'Loops', messageCount: 4, latestAt: '2026-11-19T09:02:00Z' },
      { moduleId: 'variables', moduleName: 'Variables, Data Types, and Operators',messageCount: 1, latestAt: '2026-11-18T09:00:00Z' },
    ])
    expect(JSON.stringify(review)).not.toContain('I am stuck')
  })
})

function openConversation(email: string | null, studentNumber: string, moduleId: string, parts = setup({ conversations: talked })) {
  return {
    parts,
    result: handleStaffConversation({
      email, adminEmails, lecturerEmails, studentNumber, moduleId, store: parts.store, accessLog: parts.accessLog, courses: createMemoryCourseStore(),
    }),
  }
}

describe('one conversation of a student', () => {
  it('gives the owning lecturer every message, the student\'s own included, oldest first', async () => {
    const conversation = await openConversation('lecturer@example.com', 'SWB0001', 'loops').result

    expect(conversation.student.displayName).toBe('An')
    expect(conversation).toMatchObject({ moduleId: 'loops', moduleName: 'Loops' })
    expect(conversation.messages.map(message => [message.author, message.text])).toEqual([
      ['student', 'I am stuck'],
      ['teacher', 'Where?'],
      ['teacher', 'Try a for loop'],
      ['event', '3 of 3 tests passed'],
    ])
  })

  it.each([
    { email: 'lecturer@example.com', actorRole: 'lecturer' },
  ])('logs the opening by the $actorRole with the module', async ({ email, actorRole }) => {
    const { result, parts } = openConversation(email, 'SWB0001', 'loops')
    await result

    expect(parts.accessLog.rows).toMatchObject([
      { actorEmail: email, actorRole, studentId: 'an-id', courseId: 'intro_python', opened: 'student_conversation', moduleId: 'loops' },
    ])
  })

  it('does not log the owner opening a conversation', async () => {
    const { result, parts } = openConversation('owner@example.com', 'SWB0001', 'loops')
    await result

    expect(parts.accessLog.rows).toEqual([])
  })

  it('lets an administrator open any student, with no messages where there are none', async () => {
    const conversation = await openConversation('owner@example.com', 'SWB0002', 'loops', setup({ conversations: {} })).result

    expect(conversation.messages).toEqual([])
  })

  it('writes the log before it reads a message', async () => {
    const parts = setup({ conversations: talked })
    const seen: number[] = []
    const store = { ...parts.store, conversations: async (studentId: string, courseId: string) => {
      seen.push(parts.accessLog.rows.length)
      return parts.store.conversations(studentId, courseId)
    } }

    await openConversation('lecturer@example.com', 'SWB0001', 'loops', { ...parts, store }).result

    expect(seen).toEqual([1])
  })

  it('hands over nothing when the log cannot be written', async () => {
    const parts = setup({ conversations: talked })
    const accessLog = { ...parts.accessLog, record: async () => { throw new Error('log down') } }

    await expect(openConversation('lecturer@example.com', 'SWB0001', 'loops', { ...parts, accessLog }).result).rejects.toThrow('log down')
  })

  it.each([
    { email: null, studentNumber: 'SWB0001', statusCode: 401 },
    { email: 'an@example.com', studentNumber: 'SWB0001', statusCode: 403 },
    { email: 'other@example.com', studentNumber: 'SWB0001', statusCode: 403 },
    // Refused like a student who is not theirs, so a number cannot be probed.
    { email: 'lecturer@example.com', studentNumber: 'SWB9999', statusCode: 403 },
    { email: 'owner@example.com', studentNumber: 'SWB9999', statusCode: 404 },
  ])('refuses $email for $studentNumber with $statusCode and logs nothing', async ({ email, studentNumber, statusCode }) => {
    const { result, parts } = openConversation(email, studentNumber, 'loops')

    await expect(result).rejects.toMatchObject({ statusCode })
    expect(parts.accessLog.rows).toEqual([])
  })

  it('answers 404 for a module that does not exist, and logs nothing', async () => {
    const { result, parts } = openConversation('lecturer@example.com', 'SWB0001', 'no_such_module')

    await expect(result).rejects.toMatchObject({ statusCode: 404 })
    expect(parts.accessLog.rows).toEqual([])
  })

  it('still opens a conversation in a module the course no longer lists', async () => {
    const parts = setup({ conversations: { 'an-id': [{ moduleId: 'dropped', messages: [said(1, 'student', 'old talk', null)] }] } })

    const conversation = await openConversation('lecturer@example.com', 'SWB0001', 'dropped', parts).result

    expect(conversation).toMatchObject({ moduleName: 'dropped', messages: [{ text: 'old talk' }] })
  })
})

describe('the mastery a review shows', () => {
  it('shows the owning lecturer the stored mastery and state of each module', async () => {
    const review = await open('lecturer@example.com', 'SWB0001').result

    expect(review.mastery?.modules.slice(0, 3)).toEqual([
      { moduleId: 'getting_started', name: expect.any(String), mastery: 0.97, state: 'mastered' },
      { moduleId: 'variables', name: expect.any(String), mastery: 0.4, state: 'open' },
      { moduleId: 'strings', name: expect.any(String), mastery: 0, state: 'closed' },
    ])
  })

  it('gives the owning lecturer Course progress over every module the course lists', async () => {
    const review = await open('lecturer@example.com', 'SWB0001').result

    // One module mastered of the eleven the Python course lists, the ones without content included.
    expect(review.mastery?.progress).toEqual({ mastered: 1, total: 11, percent: 9 })
    expect(review.mastery?.modules).toHaveLength(11)
  })

  it('shows a module listed without content as closed', async () => {
    const review = await open('lecturer@example.com', 'SWB0001').result
    const without = pythonCourse.modules.filter(module => !pythonCourse.studyModules.some(study => study.id === module.id))

    expect(without.length).toBeGreaterThan(0)
    expect(review.mastery?.modules.filter(module => without.some(other => other.id === module.moduleId)).map(module => module.state))
      .toEqual(without.map(() => 'closed'))
  })

  it('still writes the staff access log when the lecturer reads mastery', async () => {
    const { result, parts } = open('lecturer@example.com', 'SWB0001')
    await result
    expect(parts.accessLog.rows).toMatchObject([{ actorRole: 'lecturer', studentId: 'an-id', opened: 'student_review' }])
  })

  it('refuses another lecturer the mastery of a student outside their courses', async () => {
    await expect(open('other@example.com', 'SWB0001').result).rejects.toMatchObject({ statusCode: 403 })
  })

  it('opens a module whose unlock was recorded, as the student\'s roadmap does', async () => {
    const review = await open('lecturer@example.com', 'SWB0001', setup({ unlocks: { 'an-id': ['strings'] } })).result
    expect(review.mastery?.modules.find(module => module.moduleId === 'strings')?.state).toBe('open')
  })

  it('rebuilds missing mastery rows from evidence instead of reading them as zero', async () => {
    const parts = setup({ masteries: {} })
    const evidence = { ...createMemoryEvidenceStore(), forStudent: async () => [
      { moduleId: 'getting_started', kind: 'submission' as const, exerciseId: pythonCourse.modules[0]!.exerciseIds[0]!, allPassed: true, time: '2026-11-19T08:00:00Z' },
    ] }
    const review = await handleStaffReview({
      email: 'lecturer@example.com', adminEmails, lecturerEmails, studentNumber: 'SWB0001', store: parts.store, accessLog: parts.accessLog,
      courses: createMemoryCourseStore(), patternSources: () => ({ submissions: parts.submissions, evidence }),
    })
    // Rebuilt from the passing submission: above the prior, and the exercise counts as passed.
    expect(review.mastery?.modules[0]?.mastery).toBeGreaterThan(learningParameters.prior)
    expect(review.mastery?.modules[1]?.mastery).toBe(learningParameters.prior)
  })

  it('shows mastery to an administrator who also owns the student\'s course', async () => {
    const parts = setup()
    const review = await handleStaffReview({
      email: 'lecturer@example.com', adminEmails: 'lecturer@example.com', lecturerEmails, studentNumber: 'SWB0001', store: parts.store, accessLog: parts.accessLog, ...reading(parts.submissions),
    })
    expect(review.mastery?.modules[0]).toMatchObject({ moduleId: 'getting_started', state: 'mastered' })
  })

  it('hands the administrator no mastery and no Course progress', async () => {
    const review = await open('owner@example.com', 'SWB0001').result
    expect(review).not.toHaveProperty('mastery')
  })
})

describe('the plan and the pattern a review shows', () => {
  it('lists each revision of the plan, oldest first, with the steps in words', async () => {
    const review = await open('lecturer@example.com', 'SWB0001').result

    expect(review.plans).toHaveLength(1)
    const [plan] = review.plans
    expect(plan!.moduleId).toBe('loops')
    expect(plan!.revisions.map(revision => [revision.revision, revision.agreedAt !== null])).toEqual([[1, false], [2, true]])
    expect(plan!.revisions[0]!.steps.map(step => step.title)).toEqual(['Read the module materials', 'quiz gone'])
  })

  it('names each plan\'s module, and falls back to the id of a module the course no longer has', async () => {
    const dropped: LearningPlan = { ...plans[0]!, moduleId: 'turtle_graphics' }

    const review = await open('lecturer@example.com', 'SWB0001', setup({ learningPlans: { 'an-id': [...plans, dropped] } })).result

    expect(review.plans.map(plan => [plan.moduleId, plan.moduleName])).toEqual([
      ['loops', 'Loops'],
      ['turtle_graphics', 'turtle_graphics'],
    ])
  })

  it('names a plan stored under the legacy for_loop id', async () => {
    const legacy: LearningPlan = { ...plans[0]!, moduleId: 'for_loop' }

    const review = await open('lecturer@example.com', 'SWB0001', setup({ learningPlans: { 'an-id': [legacy] } })).result

    expect(review.plans.map(plan => [plan.moduleId, plan.moduleName])).toEqual([['for_loop', 'Loops']])
  })

  it('lists the Daily plans newest first, with what is done, beside the earlier module plans and activity', async () => {
    const plan = (day: string) => ({
      day,
      steps: [
        { moduleId: 'getting_started', kind: 'exercise' as const, ref: 'say_hello', reason: { findingId: 'mastery:getting_started', text: 'Practise greetings.' } },
        { moduleId: 'loops', kind: 'quiz' as const, ref: 'gone' },
      ],
      source: 'teacher' as const,
      decisionTurnId: null,
      createdAt: `${day}T01:00:00.000Z`,
    })
    const old: ReviewEvent[] = [{ id: 3, type: 'plan_agreed', time: '2026-11-19T08:02:00Z', payload: { moduleId: 'loops' } }]
    const parts = setup({ dailyPlans: { 'an-id': [plan('2026-12-01'), plan('2026-12-02')] }, activity: { 'an-id': [...events, ...old] } })
    await parts.submissions.record({ studentId: 'an-id', moduleId: 'getting_started', exerciseId: 'say_hello', code: 'x', results: [], outcome: 'passed', message: null })

    const review = await open('lecturer@example.com', 'SWB0001', parts).result

    expect(review.dailyPlans.map(entry => entry.day)).toEqual(['2026-12-02', '2026-12-01'])
    expect(review.dailyPlans[0]).toEqual({
      day: '2026-12-02',
      source: 'teacher',
      time: '2026-12-02T01:00:00.000Z',
      steps: [
        { kind: 'exercise', title: 'Practise: Say hello', moduleName: 'Getting Started with Programming and Python', done: true, reason: 'Practise greetings.' },
        { kind: 'quiz', title: 'quiz gone', moduleName: 'Loops', done: false, reason: null },
      ],
    })
    expect(review.plans).toHaveLength(1)
    expect(review.activity).toContainEqual(expect.objectContaining({ type: 'plan_agreed' }))
  })

  it('shows the whole learning pattern, not only the weak spots the student sees', async () => {
    const parts = setup()
    await parts.submissions.record({ studentId: 'an-id', moduleId: 'loops', exerciseId: 'sum', code: 'x', results: [], outcome: 'failed', message: null })

    const review = await open('lecturer@example.com', 'SWB0001', parts).result

    expect(review.learningPattern.weakSpots).toEqual([])
    expect(review.learningPattern.recurringErrors).toEqual([{ kind: 'failed', count: 1 }])
  })

  it('hands a student none of it: they are refused, and the plan and pattern are never read', async () => {
    const { result } = open('an@example.com', 'SWB0001')

    await expect(result).rejects.toMatchObject({ statusCode: 403 })
  })

  it('refuses a lecturer the plan and pattern of a student outside their courses', async () => {
    const { result } = open('other@example.com', 'SWB0001')

    await expect(result).rejects.toMatchObject({ statusCode: 403 })
  })
})

describe('the names a review shows', () => {
  const at = (minute: number) => `2026-11-19T08:${String(minute).padStart(2, '0')}:00Z`
  const decision = (moduleId: string, ruledMove: string, time: string) => ({
    studentId: 'an-id', moduleId, ruledMove, time, turnId: time, agent: 'teacher', proposedMove: ruledMove, proposedScope: null,
    outcome: 'ruled', verdict: 'allow', ruledScope: null, ruleId: null, reasonCode: null, masteries: [], unlockedModuleIds: [],
    verifyShieldOn: true, masteryThreshold: 0.8,
  }) as DecisionRecord

  async function namedReview(submissions: MemoryStaffReviewData['submissions'] = undefined) {
    const parts = setup()
    const store = submissions
      ? { ...parts.store, submissions: async () => [...submissions['an-id'] ?? []] }
      : parts.store
    await parts.submissions.record({ studentId: 'an-id', moduleId: 'getting_started', exerciseId: 'say_hello', code: 'x', results: [], outcome: 'failed', message: null })
    const evidence: EvidenceStore = { ...createMemoryEvidenceStore(), forStudent: async () => [
      { moduleId: 'getting_started', kind: 'submission', exerciseId: 'say_hello', allPassed: false, time: at(1) },
      { moduleId: 'getting_started', kind: 'submission', exerciseId: 'say_hello', allPassed: true, time: at(2) },
    ] }
    const quizAnswers = { ...createMemoryQuizAnswerStore(), forStudent: async () =>
      [{ time: at(3), studentId: 'an-id', moduleId: 'getting_started', questionId: 'comment-line', choice: 1, correct: false }] }
    const decisions = createMemoryDecisionLogStore()
    await decisions.append(decision('getting_started', 'hint_level_1', at(4)))
    await decisions.append(decision('getting_started', 'hint_level_2', at(5)))
    await decisions.append(decision('functions', 'hint_level_1', at(6)))
    const activity = { ...createMemoryActivityLog(), forStudent: async () => [
      { id: 1, courseId: 'intro_python', time: at(10), type: 'module_opened' as const, moduleId: 'functions', payload: {} },
      { id: 2, courseId: 'intro_python', time: at(12), type: 'mode_switched' as const, moduleId: 'functions', payload: { mode: 'practice' } },
    ] }
    return handleStaffReview({
      email: 'lecturer@example.com', adminEmails, lecturerEmails, studentNumber: 'SWB0001', store, accessLog: parts.accessLog,
      courses: createMemoryCourseStore(),
      patternSources: () => ({ submissions: parts.submissions, evidence, quizAnswers, decisions, activity }),
    })
  }

  it('names a weak spot\'s module, and each exercise or quiz question it sits on, keeping the ids', async () => {
    const review = await namedReview()

    expect(review.learningPattern.weakSpots).toMatchObject([{
      moduleId: 'getting_started',
      moduleName: 'Getting Started with Programming and Python',
      targets: [
        { kind: 'exercise', id: 'say_hello', title: 'Say hello' },
        { kind: 'question', id: 'comment-line', title: 'Quiz question 2' },
      ],
    }])
  })

  it('names the exercise behind each count of attempts', async () => {
    const review = await namedReview()

    expect(review.learningPattern.exerciseAttempts).toEqual([
      { exerciseId: 'say_hello', title: 'Say hello', attempts: 2, passed: true },
    ])
  })

  it('names the module of hint use and time on Materials, a module listed without content included', async () => {
    const review = await namedReview()

    expect(review.learningPattern.hintRungs).toEqual([
      { moduleId: 'functions', moduleName: 'Functions', rungs: [1] },
      { moduleId: 'getting_started', moduleName: 'Getting Started with Programming and Python', rungs: [1, 2] },
    ])
    expect(review.learningPattern.materialsSeconds).toEqual([
      { moduleId: 'functions', moduleName: 'Functions', seconds: 120 },
    ])
  })

  it('names each submission\'s module and exercise, and falls back to the ids the course no longer has', async () => {
    const submission = { code: 'print(1)', results: [], outcome: 'failed' as const, message: null, time: at(20) }
    const review = await namedReview({ 'an-id': [
      { ...submission, id: 's1', moduleId: 'loops', exerciseId: pythonCourse.studyModules.find(module => module.id === 'loops')!.exercises[0]!.id },
      { ...submission, id: 's2', moduleId: 'turtle_graphics', exerciseId: 'draw_square' },
    ] })

    expect(review.submissions.map(({ id, moduleId, moduleName, exerciseId, exerciseTitle }) => ({ id, moduleId, moduleName, exerciseId, exerciseTitle }))).toEqual([
      { id: 's1', moduleId: 'loops', moduleName: 'Loops', exerciseId: pythonCourse.studyModules.find(module => module.id === 'loops')!.exercises[0]!.id, exerciseTitle: pythonCourse.studyModules.find(module => module.id === 'loops')!.exercises[0]!.title },
      { id: 's2', moduleId: 'turtle_graphics', moduleName: 'turtle_graphics', exerciseId: 'draw_square', exerciseTitle: 'draw_square' },
    ])
  })
})

describe('the activity a review lists', () => {
  it('keeps the events behind a signal even when they are older than the latest ones', async () => {
    const parts = setup()
    const quiet = Array.from({ length: 150 }, (_, index): ReviewEvent => ({
      id: 10 + index,
      type: 'module_opened',
      time: '2026-11-19T09:00:00Z',
      payload: { moduleId: 'loops' },
    }))
    const store = createMemoryStaffReviewStore({
      students: [an],
      courses: [{ id: 'intro_python', ownerEmail: 'lecturer@example.com', enrolled: ['an-id'] }],
      activity: { 'an-id': [...events, ...quiet] },
    })

    const review = await handleStaffReview({
      email: 'lecturer@example.com',
      adminEmails,
      lecturerEmails,
      studentNumber: 'SWB0001',
      store,
      accessLog: parts.accessLog,
      ...reading(parts.submissions),
    })

    const listed = review.activity.map(event => event.id)
    for (const signal of review.signals) for (const id of signal.eventIds) expect(listed).toContain(id)
    expect(listed).toEqual([...listed].sort((left, right) => right - left))
    expect(review.activity.length).toBeLessThan(quiet.length + events.length)
  })
})

const checked = (id: string, overrides: Partial<StoredMistakeRecord>): StoredMistakeRecord => ({
  id,
  source: 'submission',
  moduleId: 'loops',
  exerciseId: 'sum',
  questionId: null,
  evidenceRef: 's1',
  errorKind: 'logic',
  observation: 'Stops one short of the last value.',
  confidence: 'medium',
  recordedAt: '2026-11-19T08:02:00Z',
  ...overrides,
})

describe('the Mistake records a review shows', () => {
  it('lists each checked record, newest first, with a link to the work it was found in', async () => {
    const review = await open('lecturer@example.com', 'SWB0001', setup({
      mistakeRecords: { 'an-id': [checked('r1', {})] },
    })).result

    expect(review.mistakeRecords).toEqual([{
      id: 'r1',
      source: 'submission',
      moduleId: 'loops',
      moduleName: 'Loops',
      exerciseId: 'sum',
      questionId: null,
      errorKind: 'logic',
      observation: 'Stops one short of the last value.',
      confidence: 'medium',
      time: '2026-11-19T08:02:00Z',
      evidence: { kind: 'submission', submissionId: 's1' },
    }])
  })

  it('links a Run and a Quiz answer to their activity events, and keeps those events listed however old', async () => {
    const run: ReviewEvent = { id: 3, type: 'run_finished', time: '2026-11-19T07:00:00Z', payload: { eventId: 'run-1', moduleId: 'loops', exerciseId: 'sum', outcome: 'error' } }
    const quiz: ReviewEvent = { id: 4, type: 'quiz_answered', time: '2026-11-19T07:01:00Z', payload: { eventId: 'quiz-1', moduleId: 'loops', questionId: 'q1', correct: false, choice: 2 } }
    const filler: ReviewEvent[] = Array.from({ length: 120 }, (_, index) => ({ id: 100 + index, type: 'module_opened', time: '2026-11-20T08:00:00Z', payload: {} }))
    const review = await open('lecturer@example.com', 'SWB0001', setup({
      activity: { 'an-id': [run, quiz, ...filler] },
      mistakeRecords: { 'an-id': [
        checked('r-run', { source: 'run', evidenceRef: 'run-1', recordedAt: '2026-11-19T07:00:05Z' }),
        checked('r-quiz', { source: 'quiz_answer', exerciseId: null, questionId: 'q1', evidenceRef: 'quiz-1', recordedAt: '2026-11-19T07:01:05Z' }),
      ] },
    })).result

    expect(review.mistakeRecords.map(record => [record.id, record.evidence])).toEqual([
      ['r-quiz', { kind: 'event', eventId: 4 }],
      ['r-run', { kind: 'event', eventId: 3 }],
    ])
    expect(review.activity.map(event => event.id)).toEqual(expect.arrayContaining([3, 4]))
  })

  it('links a chat observation to the student\'s message in that module\'s conversation', async () => {
    const review = await open('lecturer@example.com', 'SWB0001', setup({
      mistakeRecords: { 'an-id': [checked('r-chat', { source: 'student_message', evidenceRef: 'm1' })] },
    })).result

    expect(review.mistakeRecords[0]!.evidence).toEqual({ kind: 'message', moduleId: 'loops', messageId: 'm1' })
  })

  it.each([
    { case: 'a Submission that is not in the reviewed work', record: { evidenceRef: 'someone-elses-submission' } },
    { case: 'a Submission on another exercise', record: { exerciseId: 'other' } },
    { case: 'a Run event that does not exist', record: { source: 'run' as const, evidenceRef: 'no-such-run' } },
    { case: 'the Teacher\'s message rather than the student\'s', record: { source: 'student_message' as const, evidenceRef: 'm2' } },
  ])('shows a record whose reference is invalid ($case) with no evidence link', async ({ record }) => {
    const review = await open('lecturer@example.com', 'SWB0001', setup({
      conversations: { 'an-id': [{ moduleId: 'loops', messages: [
        { id: 'm1', sequence: 1, author: 'student', text: 'hi', exerciseId: 'sum', time: null },
        { id: 'm2', sequence: 2, author: 'teacher', text: 'hello', exerciseId: 'sum', time: null },
      ] }] },
      mistakeRecords: { 'an-id': [checked('r1', record)] },
    })).result

    expect(review.mistakeRecords).toMatchObject([{ id: 'r1', evidence: null }])
  })

  it('refuses a lecturer outside the student\'s enrolment and never reads the records', async () => {
    const parts = setup({ mistakeRecords: { 'an-id': [checked('r1', {})] } })
    let read = false
    parts.store.mistakeRecords = async () => {
      read = true
      return []
    }

    await expect(open('other@example.com', 'SWB0001', parts).result).rejects.toMatchObject({ statusCode: 403 })
    expect(read).toBe(false)
    expect(parts.accessLog.rows).toEqual([])
  })

  it('lists none for a student with no history, and still logs the opening', async () => {
    const { result, parts } = open('lecturer@example.com', 'SWB0001')

    expect((await result).mistakeRecords).toEqual([])
    expect(parts.accessLog.rows).toMatchObject([{ opened: 'student_review', studentId: 'an-id' }])
  })
})

const analysed = { mistakes: [{ evidenceRef: 's1', errorKind: 'logic' as const, observation: 'Stops one short of the last value.', confidence: 'medium' as const }], pattern: 'new' as const, suggestedFocus: 'concept' as const }

const run = (turnId: string, overrides: Partial<StoredCoLearnerRun>): StoredCoLearnerRun => ({
  turnId,
  source: 'submission',
  moduleId: 'loops',
  exerciseId: 'sum',
  questionId: null,
  evidenceRef: 's1',
  startedAt: '2026-11-19T08:01:30Z',
  modelMs: 1200,
  verificationMs: 4,
  tokens: { input: 900, output: 80 },
  outcome: 'ok',
  verdict: 'allow',
  analysis: analysed,
  rawOutput: null,
  ...overrides,
})

describe('the Co-learner runs a review shows', () => {
  it('lists each run, newest first, with its stage timings, tokens, outcome, checked analysis and evidence link', async () => {
    const review = await open('lecturer@example.com', 'SWB0001', setup({
      coLearnerRuns: { 'an-id': [
        run('t1', { rawOutput: '{"mistakes":[]}' }),
        run('t2', { startedAt: '2026-11-19T09:00:00Z', modelMs: 5000, tokens: { input: null, output: null }, outcome: 'timeout', verdict: null, analysis: null }),
      ] },
    })).result

    expect(review.coLearnerRuns).toEqual([
      {
        turnId: 't2', source: 'submission', moduleId: 'loops', moduleName: 'Loops', exerciseId: 'sum', questionId: null,
        startedAt: '2026-11-19T09:00:00Z', modelMs: 5000, verificationMs: 4, tokens: { input: null, output: null },
        outcome: 'timeout', verdict: null, analysis: null, rawOutput: null, evidence: { kind: 'submission', submissionId: 's1' },
      },
      {
        turnId: 't1', source: 'submission', moduleId: 'loops', moduleName: 'Loops', exerciseId: 'sum', questionId: null,
        startedAt: '2026-11-19T08:01:30Z', modelMs: 1200, verificationMs: 4, tokens: { input: 900, output: 80 },
        outcome: 'ok', verdict: 'allow', analysis: analysed, rawOutput: '{"mistakes":[]}', evidence: { kind: 'submission', submissionId: 's1' },
      },
    ])
  })

  it('shows a blocked run with its verdict and no analysis', async () => {
    const review = await open('owner@example.com', 'SWB0001', setup({
      coLearnerRuns: { 'an-id': [run('t1', { outcome: 'blocked', verdict: 'block', analysis: null })] },
    })).result

    expect(review.coLearnerRuns).toMatchObject([{ turnId: 't1', outcome: 'blocked', verdict: 'block', analysis: null }])
  })

  it('links a Run\'s log to its activity event and keeps that event listed however old', async () => {
    const finished: ReviewEvent = { id: 3, type: 'run_finished', time: '2026-11-19T07:00:00Z', payload: { eventId: 'run-1', moduleId: 'loops', exerciseId: 'sum', outcome: 'error' } }
    const filler: ReviewEvent[] = Array.from({ length: 120 }, (_, index) => ({ id: 100 + index, type: 'module_opened', time: '2026-11-20T08:00:00Z', payload: {} }))
    const review = await open('lecturer@example.com', 'SWB0001', setup({
      activity: { 'an-id': [finished, ...filler] },
      coLearnerRuns: { 'an-id': [run('t1', { source: 'run', evidenceRef: 'run-1', outcome: 'timeout', verdict: null, analysis: null })] },
    })).result

    expect(review.coLearnerRuns[0]!.evidence).toEqual({ kind: 'event', eventId: 3 })
    expect(review.activity.map(event => event.id)).toContain(3)
  })

  it('hands over no prompt and no message text in a run, only the raw output of the model', async () => {
    const review = await open('lecturer@example.com', 'SWB0001', setup({ coLearnerRuns: { 'an-id': [run('t1', {})] } })).result

    expect(Object.keys(review.coLearnerRuns[0]!).sort()).toEqual([
      'analysis', 'evidence', 'exerciseId', 'modelMs', 'moduleId', 'moduleName', 'outcome', 'questionId',
      'rawOutput', 'source', 'startedAt', 'tokens', 'turnId', 'verdict', 'verificationMs',
    ])
  })

  it('refuses a lecturer outside the student\'s enrolment and a student, and never reads the runs', async () => {
    for (const email of ['other@example.com', 'an@example.com']) {
      const parts = setup({ coLearnerRuns: { 'an-id': [run('t1', {})] } })
      let read = false
      parts.store.coLearnerRuns = async () => {
        read = true
        return []
      }

      await expect(open(email, 'SWB0001', parts).result).rejects.toMatchObject({ statusCode: 403 })
      expect(read).toBe(false)
      expect(parts.accessLog.rows).toEqual([])
    }
  })

  it('refuses a caller with no session and never reads the runs', async () => {
    const parts = setup({ coLearnerRuns: { 'an-id': [run('t1', {})] } })
    let read = false
    parts.store.coLearnerRuns = async () => {
      read = true
      return []
    }

    await expect(open(null, 'SWB0001', parts).result).rejects.toMatchObject({ statusCode: 401 })
    expect(read).toBe(false)
  })

  it('writes the staff access log before it reads the runs', async () => {
    const parts = setup()
    let loggedFirst = false
    parts.store.coLearnerRuns = async () => {
      loggedFirst = parts.accessLog.rows.length === 1
      return []
    }

    await open('lecturer@example.com', 'SWB0001', parts).result

    expect(loggedFirst).toBe(true)
  })
})

describe('reading the staff access log', () => {
  async function read(email: string | null, accessLog = setup().accessLog) {
    return handleStaffAccess({
      email,
      adminEmails,
      accessLog,
      courses: createMemoryCourseStore(),
    })
  }

  it('shows an administrator who opened which student, newest first', async () => {
    const parts = setup()
    await open('lecturer@example.com', 'SWB0001', parts).result
    await open('owner@example.com', 'SWB0001', parts).result

    const answer = await read('owner@example.com', parts.accessLog)

    expect(answer.staffAccess.map(entry => [entry.actorEmail, entry.studentNumber, entry.opened])).toEqual([
      ['lecturer@example.com', 'SWB0001', 'student_review'],
    ])
  })

  it('names the module of a conversation that was opened', async () => {
    const parts = setup({ conversations: talked })
    await open('lecturer@example.com', 'SWB0001', parts).result
    await openConversation('lecturer@example.com', 'SWB0001', 'loops', parts).result

    const answer = await read('owner@example.com', parts.accessLog)

    expect(answer.staffAccess.map(entry => [entry.opened, entry.moduleName])).toEqual([
      ['student_conversation', 'Loops'],
      ['student_review', null],
    ])
  })

  it('names a conversation opened under the legacy for_loop id', async () => {
    const parts = setup({ conversations: { 'an-id': [{ moduleId: 'for_loop', messages: [] }] } })
    await openConversation('lecturer@example.com', 'SWB0001', 'for_loop', parts).result

    const answer = await read('owner@example.com', parts.accessLog)

    expect(answer.staffAccess.map(entry => entry.moduleName)).toEqual(['Loops'])
  })

  it.each(['lecturer@example.com', 'an@example.com'])('refuses %s', async (email) => {
    await expect(read(email)).rejects.toMatchObject({ statusCode: 403 })
  })
})

describe('one module\'s Knowledge Tracing', () => {
  const exercise = pythonCourse.modules[0]!.exerciseIds[0]!
  // A threshold one passed exercise reaches (0.1 -> 0.433), so the first-mastered step is easy to see.
  const course = { ...pythonCourse, masteryThreshold: 0.4 }
  const anEvidence: TimedObservation[] = [
    { moduleId: 'getting_started', kind: 'submission', exerciseId: exercise, allPassed: true, time: '2026-11-19T08:00:00Z' },
    { moduleId: 'variables', kind: 'submission', exerciseId: 'elsewhere', allPassed: true, time: '2026-11-19T08:00:30Z' },
    { moduleId: 'getting_started', kind: 'quiz_answer', questionId: 'q1', allPassed: false, time: '2026-11-19T08:01:00Z' },
    { moduleId: 'getting_started', kind: 'submission', exerciseId: exercise, allPassed: true, time: '2026-11-19T08:03:00Z' },
    { moduleId: 'getting_started', kind: 'quiz_answer', questionId: 'q1', allPassed: true, time: '2026-11-19T08:04:00Z' },
    { moduleId: 'getting_started', kind: 'quiz_answer', questionId: 'q1', allPassed: true, time: '2026-11-19T08:05:00Z' },
    { moduleId: 'gone_module', kind: 'submission', exerciseId: 'old', allPassed: false, time: '2026-11-19T08:06:00Z' },
  ]

  function tracing(email: string | null, moduleId: string) {
    const parts = setup({
      courseHistory: {
        intro_python: [{ action: 'mastery_threshold_changed', actorEmail: 'lecturer@example.com', time: '2026-11-19T08:02:00Z', previousThreshold: 0.6, masteryThreshold: 0.4 }],
        other_course: [{ action: 'mastery_threshold_changed', actorEmail: 'other@example.com', time: '2026-11-19T09:00:00Z', previousThreshold: 0.4, masteryThreshold: 0.9 }],
      },
    })
    const reads: string[] = []
    const appended: unknown[] = []
    const evidence = (courseId: string): EvidenceStore => ({
      async append(row) {
        appended.push(row)
        throw new Error('nothing is written')
      },
      async forStudent(studentId) {
        reads.push(`${courseId} ${studentId} after ${parts.accessLog.rows.length} log rows`)
        const stray: TimedObservation = { moduleId: 'getting_started', kind: 'submission', exerciseId: exercise, allPassed: false, time: '2026-11-19T07:00:00Z' }
        return courseId === 'intro_python' && studentId === 'an-id' ? anEvidence : [stray]
      },
    })
    const result = handleKnowledgeTracing({
      email, adminEmails, lecturerEmails, studentNumber: 'SWB0001', moduleId,
      store: parts.store, accessLog: parts.accessLog, courses: createMemoryCourseStore([course]), evidence,
      decisions: () => createMemoryDecisionLogStore(),
    })
    return { parts, reads, appended, result }
  }

  it('shows the course\'s lecturer each step oldest first, with its tag, reason and the first-mastered mark', async () => {
    const trace = await tracing('lecturer@example.com', 'getting_started').result

    expect(trace.student.studentNumber).toBe('SWB0001')
    expect(trace).toMatchObject({ moduleId: 'getting_started', moduleName: pythonCourse.modules[0]!.name, prior: 0.1, threshold: 0.4 })
    expect(trace.steps.map(step => [step.evidence.kind, step.time, step.tag, step.reason, step.firstMastered])).toEqual([
      ['submission', '2026-11-19T08:00:00Z', 'raised', null, true],
      ['quiz_answer', '2026-11-19T08:01:00Z', 'held', null, false],
      ['submission', '2026-11-19T08:03:00Z', 'did_not_count', 'exercise_already_passed', false],
      ['quiz_answer', '2026-11-19T08:04:00Z', 'raised', null, false],
      ['quiz_answer', '2026-11-19T08:05:00Z', 'did_not_count', 'question_already_answered_right', false],
    ])
    expect(trace.steps[0]).toMatchObject({ before: 0.1, evidence: { kind: 'submission', exerciseId: exercise, passed: true } })
    expect(trace.steps[0]!.after).toBeCloseTo(0.433, 3)
    expect(trace.steps[1]).toMatchObject({ evidence: { kind: 'quiz_answer', questionId: 'q1', passed: false } })
    expect(trace.steps[1]!.after).toBe(trace.steps[1]!.before)
  })

  it('marks the steps taken under a threshold other than today\'s, from the Course history', async () => {
    const trace = await tracing('lecturer@example.com', 'getting_started').result
    expect(trace.steps.map(step => step.thresholdChanged)).toEqual([true, true, false, false, false])
  })

  it('shows only the prior for a module with no evidence', async () => {
    const trace = await tracing('lecturer@example.com', 'strings').result
    expect(trace).toMatchObject({ moduleId: 'strings', prior: 0.1, steps: [] })
  })

  it('still traces a module the course no longer lists when it has evidence', async () => {
    const trace = await tracing('lecturer@example.com', 'gone_module').result
    expect(trace.moduleName).toBe('gone_module')
    expect(trace.steps.map(step => step.evidence.kind)).toEqual(['submission'])
  })

  it('answers 404 for a module neither listed nor with evidence', async () => {
    await expect(tracing('lecturer@example.com', 'no_such').result).rejects.toMatchObject({ statusCode: 404 })
  })

  it.each([
    { case: 'another lecturer', email: 'other@example.com', status: 403 },
    { case: 'an administrator who does not own the course', email: 'owner@example.com', status: 403 },
    { case: 'a student', email: 'an@example.com', status: 403 },
    { case: 'no session', email: null, status: 401 },
  ])('refuses $case, and logs and reads nothing', async ({ email, status }) => {
    const { result, parts, reads } = tracing(email, 'getting_started')
    await expect(result).rejects.toMatchObject({ statusCode: status })
    expect(parts.accessLog.rows).toEqual([])
    expect(reads).toEqual([])
  })

  it('writes the log with the module before it reads any evidence, and writes nothing else', async () => {
    const { result, parts, reads, appended } = tracing('lecturer@example.com', 'getting_started')
    await result
    expect(parts.accessLog.rows).toMatchObject([{ actorEmail: 'lecturer@example.com', actorRole: 'lecturer', studentId: 'an-id', courseId: 'intro_python', opened: 'knowledge_tracing', moduleId: 'getting_started' }])
    expect(reads).toEqual(['intro_python an-id after 1 log rows'])
    expect(appended).toEqual([])
  })

  it('hands over nothing when the log cannot be written', async () => {
    const { parts } = tracing('lecturer@example.com', 'getting_started')
    const failing = handleKnowledgeTracing({
      email: 'lecturer@example.com', adminEmails, lecturerEmails, studentNumber: 'SWB0001', moduleId: 'getting_started',
      store: parts.store, courses: createMemoryCourseStore([course]),
      accessLog: { ...parts.accessLog, record: async () => { throw new Error('log down') } },
      evidence: () => { throw new Error('read before log') },
      decisions: () => { throw new Error('read before log') },
    })
    await expect(failing).rejects.toThrow('log down')
  })

  it('never shows another student\'s or another course\'s evidence', async () => {
    const trace = await tracing('lecturer@example.com', 'getting_started').result
    expect(trace.steps.map(step => step.time)).not.toContain('2026-11-19T07:00:00Z')
    expect(trace.steps).toHaveLength(5)
  })
})

describe('the activity between Knowledge Tracing steps', () => {
  const exercise = pythonCourse.modules[0]!.exerciseIds[0]!
  const course = { ...pythonCourse, masteryThreshold: 0.4 }
  // Steps at 08:00, 08:01 and 08:03.
  const evidence: TimedObservation[] = [
    { moduleId: 'getting_started', kind: 'submission', exerciseId: exercise, allPassed: false, time: '2026-11-19T08:00:00Z' },
    { moduleId: 'getting_started', kind: 'quiz_answer', questionId: 'q1', allPassed: true, time: '2026-11-19T08:01:00Z' },
    { moduleId: 'getting_started', kind: 'submission', exerciseId: exercise, allPassed: true, time: '2026-11-19T08:03:00Z' },
  ]
  const activity: ReviewEvent[] = [
    { id: 1, type: 'run_finished', time: '2026-11-19T07:59:00Z', payload: { exerciseId: exercise, outcome: 'error' } },
    { id: 2, type: 'run_finished', time: '2026-11-19T08:00:30Z', payload: { exerciseId: 'elsewhere', moduleId: 'variables', outcome: 'ok' } },
    { id: 3, type: 'pasted', time: '2026-11-19T08:02:00Z', payload: { exerciseId: exercise, characters: 300 } },
    { id: 4, type: 'pasted', time: '2026-11-19T08:02:10Z', payload: { exerciseId: exercise, characters: 50 } },
    // On the materials from 08:02:30 to 08:03:30: 30 seconds either side of the 08:03 step.
    { id: 5, type: 'module_opened', time: '2026-11-19T08:02:30Z', payload: { moduleId: 'getting_started' } },
    { id: 6, type: 'mode_switched', time: '2026-11-19T08:03:30Z', payload: { mode: 'practice' } },
    { id: 7, type: 'run_finished', time: '2026-11-19T08:10:00Z', payload: { exerciseId: exercise, moduleId: 'getting_started', outcome: 'ok' } },
  ]
  const mistake: StoredMistakeRecord = {
    id: 'mr1', source: 'submission', moduleId: 'getting_started', exerciseId: exercise, questionId: null,
    errorKind: 'logic', observation: 'o', confidence: 'high', evidenceRef: 'x', recordedAt: '2026-11-19T08:00:05Z',
  }
  const message = (id: string, time: string | null): ReviewMessage => ({ id, sequence: 1, author: 'student', text: 'private words', exerciseId: exercise, time })

  async function trace() {
    const parts = setup({
      activity: {
        'an-id': activity,
        'binh-id': [{ id: 99, type: 'run_finished', time: '2026-11-19T08:00:40Z', payload: { exerciseId: exercise, moduleId: 'getting_started', outcome: 'ok' } }],
      },
      mistakeRecords: { 'an-id': [mistake, { ...mistake, id: 'mr2', moduleId: 'variables' }] },
      conversations: {
        'an-id': [
          { moduleId: 'getting_started', messages: [message('m1', '2026-11-19T08:00:10Z'), message('m2', '2026-11-19T08:00:20Z'), message('m3', null)] },
          { moduleId: 'variables', messages: [message('m4', '2026-11-19T08:00:10Z')] },
        ],
      },
    })
    const decisions = createMemoryDecisionLogStore()
    const decision = (studentId: string, moduleId: string, ruledMove: string, time: string) =>
      decisions.append({ studentId, moduleId, ruledMove, time, turnId: time, agent: 'teacher', proposedMove: ruledMove, proposedScope: null, outcome: 'ruled', verdict: 'allow', ruledScope: null, ruleId: null, reasonCode: null, masteries: [], unlockedModuleIds: [], verifyShieldOn: true, masteryThreshold: 0.4 } as DecisionRecord)
    await decision('an-id', 'getting_started', 'hint_level_2', '2026-11-19T08:00:40Z')
    await decision('an-id', 'getting_started', 'explain', '2026-11-19T08:00:45Z')
    await decision('an-id', 'variables', 'hint_level_1', '2026-11-19T08:00:50Z')
    await decision('binh-id', 'getting_started', 'hint_level_3', '2026-11-19T08:00:50Z')
    const reads: string[] = []
    const result = await handleKnowledgeTracing({
      email: 'lecturer@example.com', adminEmails, lecturerEmails, studentNumber: 'SWB0001', moduleId: 'getting_started',
      store: parts.store, accessLog: parts.accessLog, courses: createMemoryCourseStore([course]),
      evidence: () => ({ append: async () => {}, forStudent: async () => evidence }),
      decisions: (courseId) => {
        reads.push(`${courseId} after ${parts.accessLog.rows.length} log rows`)
        return decisions
      },
    })
    return { result, reads }
  }

  const empty = { runs: [], hintRungs: [], materialsSeconds: 0, largePastes: [], mistakes: [], messageCount: 0 }

  it('puts each kind of activity under the first step after it, and the rest after the last step', async () => {
    const { result } = await trace()
    expect(result.steps.map(step => step.activity)).toEqual([
      { ...empty, runs: [{ exerciseId: exercise, outcome: 'error' }] },
      { ...empty, hintRungs: [2], mistakes: [{ errorKind: 'logic', exerciseId: exercise, questionId: null }], messageCount: 2 },
      { ...empty, largePastes: [{ exerciseId: exercise, characters: 300 }], materialsSeconds: 30 },
    ])
    expect(result.trailingActivity).toEqual({ ...empty, runs: [{ exerciseId: exercise, outcome: 'ok' }], materialsSeconds: 30 })
  })

  it('counts messages without copying any of their text', async () => {
    const { result } = await trace()
    expect(JSON.stringify(result)).not.toContain('private words')
  })

  it('reads the Decision log for the course only after the opening is logged', async () => {
    const { reads } = await trace()
    expect(reads).toEqual(['intro_python after 1 log rows'])
  })

  it('counts the messages that kept no time apart, instead of dropping them', async () => {
    const { result } = await trace()
    expect(result.untimedMessageCount).toBe(1)
  })
})

describe('what Knowledge Tracing reads', () => {
  const exercise = pythonCourse.modules[0]!.exerciseIds[0]!
  const course = { ...pythonCourse, masteryThreshold: 0.4 }
  const evidence: TimedObservation[] = [
    { moduleId: 'getting_started', kind: 'quiz_answer', questionId: 'q1', allPassed: false, time: '2026-11-19T08:00:00Z' },
    { moduleId: 'getting_started', kind: 'submission', exerciseId: exercise, allPassed: true, time: '2026-11-19T08:05:00Z' },
  ]
  const hint = (studentId: string, ruledMove: string, time: string) => ({
    studentId, moduleId: 'getting_started', ruledMove, time, turnId: time, agent: 'teacher', proposedMove: ruledMove, proposedScope: null,
    outcome: 'ruled', verdict: 'allow', ruledScope: null, ruleId: null, reasonCode: null, masteries: [], unlockedModuleIds: [],
    verifyShieldOn: true, masteryThreshold: 0.4,
  }) as DecisionRecord

  function tracing(extra: Partial<MemoryStaffReviewData> = {}, decisionsFor: (courseId: string) => ReturnType<typeof createMemoryDecisionLogStore> = () => createMemoryDecisionLogStore()) {
    const parts = setup(extra)
    return {
      parts,
      result: handleKnowledgeTracing({
        email: 'lecturer@example.com', adminEmails, lecturerEmails, studentNumber: 'SWB0001', moduleId: 'getting_started',
        store: parts.store, accessLog: parts.accessLog, courses: createMemoryCourseStore([course]),
        evidence: () => ({ append: async () => {}, forStudent: async () => evidence }),
        decisions: decisionsFor,
      }),
    }
  }

  it('reads every hint rung the student reached in the course, past the Decision log\'s newest hundred', async () => {
    const decisions = createMemoryDecisionLogStore()
    for (let index = 0; index < 150; index += 1) {
      await decisions.append(hint('an-id', 'hint_level_1', new Date(Date.parse('2026-11-19T07:00:00Z') + index * 1000).toISOString()))
    }
    const trace = await tracing({}, () => decisions).result
    expect(trace.steps[0]!.activity.hintRungs).toHaveLength(150)
  })

  it('leaves the Decision log\'s other readers at the newest hundred', async () => {
    const decisions = createMemoryDecisionLogStore()
    for (let index = 0; index < 150; index += 1) {
      await decisions.append(hint('an-id', 'hint_level_1', new Date(Date.parse('2026-11-19T07:00:00Z') + index * 1000).toISOString()))
    }
    expect(await decisions.list({ studentId: 'an-id' })).toHaveLength(100)
  })

  it('never shows another course\'s activity, Mistake records, messages or hint rungs', async () => {
    const elsewhere = { courseId: 'other_course' }
    const otherDecisions = createMemoryDecisionLogStore()
    await otherDecisions.append(hint('an-id', 'hint_level_3', '2026-11-19T07:59:00Z'))
    const trace = await tracing({
      courses: [
        { id: 'intro_python', ownerEmail: 'lecturer@example.com', enrolled: ['an-id'] },
        { id: 'other_course', ownerEmail: 'other@example.com', enrolled: ['an-id', 'binh-id'] },
      ],
      activity: { 'an-id': [
        { ...elsewhere, id: 1, type: 'run_finished', time: '2026-11-19T07:59:00Z', payload: { exerciseId: exercise, moduleId: 'getting_started', outcome: 'error' } },
        { ...elsewhere, id: 2, type: 'pasted', time: '2026-11-19T07:59:10Z', payload: { exerciseId: exercise, moduleId: 'getting_started', characters: 900 } },
        { ...elsewhere, id: 3, type: 'module_opened', time: '2026-11-19T07:58:00Z', payload: { moduleId: 'getting_started' } },
        { ...elsewhere, id: 4, type: 'mode_switched', time: '2026-11-19T07:59:30Z', payload: { mode: 'practice' } },
      ] },
      mistakeRecords: { 'an-id': [{
        ...elsewhere, id: 'mr9', source: 'submission', moduleId: 'getting_started', exerciseId: exercise, questionId: null,
        errorKind: 'logic', observation: 'o', confidence: 'high', evidenceRef: 'x', recordedAt: '2026-11-19T07:59:00Z',
      }] },
      conversations: { 'an-id': [{ ...elsewhere, moduleId: 'getting_started', messages: [
        { id: 'm9', sequence: 1, author: 'student', text: 'elsewhere', exerciseId: exercise, time: '2026-11-19T07:59:00Z' },
        { id: 'm10', sequence: 2, author: 'student', text: 'elsewhere', exerciseId: exercise, time: null },
      ] }] },
    }, courseId => courseId === 'other_course' ? otherDecisions : createMemoryDecisionLogStore()).result

    const nothing = { runs: [], hintRungs: [], materialsSeconds: 0, largePastes: [], mistakes: [], messageCount: 0 }
    expect([...trace.steps.map(step => step.activity), trace.trailingActivity]).toEqual([nothing, nothing, nothing])
    expect(trace.untimedMessageCount).toBe(0)
  })

  it('writes the log before any of its reads', async () => {
    const parts = setup()
    const reads: string[] = []
    const logged = () => parts.accessLog.rows.length
    const note = <T>(name: string, value: T) => {
      reads.push(`${name} after ${logged()}`)
      return value
    }
    const store = {
      ...parts.store,
      activity: (...args: Parameters<typeof parts.store.activity>) => note('activity', parts.store.activity(...args)),
      mistakeRecords: (...args: Parameters<typeof parts.store.mistakeRecords>) => note('mistakeRecords', parts.store.mistakeRecords(...args)),
      conversations: (...args: Parameters<typeof parts.store.conversations>) => note('conversations', parts.store.conversations(...args)),
      thresholdChanges: (...args: Parameters<typeof parts.store.thresholdChanges>) => note('thresholdChanges', parts.store.thresholdChanges(...args)),
    }
    const courses = createMemoryCourseStore([course])
    await handleKnowledgeTracing({
      email: 'lecturer@example.com', adminEmails, lecturerEmails, studentNumber: 'SWB0001', moduleId: 'getting_started',
      store, accessLog: parts.accessLog,
      courses: { ...courses, course: courseId => note('course', courses.course(courseId)) },
      evidence: () => ({ append: async () => {}, forStudent: async () => note('evidence', evidence) }),
      decisions: () => {
        const log = createMemoryDecisionLogStore()
        return { ...log, list: query => note('decisions', log.list(query)) }
      },
    })
    expect([...reads].sort()).toEqual(['activity', 'conversations', 'course', 'decisions', 'evidence', 'mistakeRecords', 'thresholdChanges'].map(name => `${name} after 1`))
  })

  it('ends, under an unchanged threshold, at the mastery the Staff review shows for the module', async () => {
    // The rows the student model stores from this evidence, one for every module of the course.
    const stored = estimateMastery(evidence, course.modules.map(module => module.id), masteryParametersFor(course.masteryThreshold))
    const extra = { masteries: { 'an-id': stored } }
    const trace = await tracing(extra).result
    const parts = setup(extra)
    const review = await handleStaffReview({
      email: 'lecturer@example.com', adminEmails, lecturerEmails, studentNumber: 'SWB0001', store: parts.store, accessLog: parts.accessLog,
      courses: createMemoryCourseStore([course]), patternSources: () => ({ submissions: parts.submissions }),
    })
    const shown = review.mastery!.modules.find(module => module.moduleId === 'getting_started')!.mastery
    expect(trace.steps.at(-1)!.after).toBe(shown)
    expect(shown).toBeGreaterThan(trace.prior)
  })
})
