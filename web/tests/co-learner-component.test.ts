import { describe, expect, it, vi } from 'vitest'
import { pythonCourse, pythonCourseSpec } from '../server/course'
import {
  createCoLearner,
  learningContext,
  planningBrief,
  type AnalysisModel,
  type AnalysisRequest,
  type CoLearnerScope,
  type EvidenceAnalysis,
  type PlanningBrief,
  type PlanningBriefInput,
} from '../server/co-learner'
import type { CheckedChatAnalysis, MistakeAnalysisRun, MistakeAnalysisStore } from '../server/storage/mistake-analysis-store'
import { createMemoryQuizAnswerStore } from '../server/storage/quiz-answer-store'
import { createMemorySubmissionStore, type SubmissionStore } from '../server/storage/submission-store'
import { createMemoryMasteryStore, standingFor, storedCourseEstimate } from '../server/student-model'

const studentId = '6f1b0c1e-1111-4111-8111-111111111111'
const courseId = 'intro_python'
const moduleId = 'getting_started'
const observation = 'The greeting omits the expected opening words.'
const failedTest = { name: 'greeting for An', passed: false, expected: 'Hello, An', actual: 'An' }

const spec = structuredClone(pythonCourseSpec)
const content = spec.modules.find(module => module.id === moduleId)?.content
if (!content) throw new Error('Missing module fixture')
const exercise = content.exercises[0]
const question = content.quiz[0]
const scope: CoLearnerScope = { studentId, courseId, moduleId, exercise }

describe('the Co-learner mastery read', () => {
  it('reads a server-bound stored snapshot without a Teacher, model call or write', async () => {
    const mastery = createMemoryMasteryStore()
    const rows = pythonCourse.modules.map(module => ({
      moduleId: module.id, mastery: 0.42, passedExercise: false, everMastered: false,
    }))
    await mastery.save(studentId, rows)
    await mastery.save('another-student', rows.map(row => ({ ...row, mastery: 0.91 })))
    const input = {
      studentId,
      course: pythonCourse,
      standing: standingFor(storedCourseEstimate(pythonCourse, await mastery.forStudent(studentId)), moduleId),
    }
    const { coLearner, analyse, runs } = setup()
    const result = await coLearner.readMastery(scope, input)
    expect(result).toEqual({
      modules: pythonCourse.modules.map((module, index) => ({
        id: module.id, name: module.name, state: index === 0 ? 'open' : 'closed', mastery: 0.42,
      })),
      masteryThreshold: pythonCourse.masteryThreshold,
      maximum: 1,
    })
    expect(analyse).not.toHaveBeenCalled()
    expect(runs).toEqual([])
    expect(await mastery.forStudent(studentId)).toEqual(rows)
    await expect(coLearner.readMastery({ ...scope, studentId: 'another-student' }, input)).rejects.toThrow()
    await expect(coLearner.readMastery({ ...scope, courseId: 'another-course' }, input)).rejects.toThrow()
  })

  it('returns only modules in the bound course, including when other course modules are in the snapshot', async () => {
    const course = { ...pythonCourse, id: 'short-course', modules: pythonCourse.modules.slice(0, 1), masteryThreshold: 0.8 }
    const { coLearner } = setup()
    const result = await coLearner.readMastery({ ...scope, courseId: course.id }, {
      studentId, course,
      standing: {
        currentModuleId: moduleId,
        masteries: [{ moduleId, mastery: 0.87 }, { moduleId: 'another-course-module', mastery: 0.99 }],
        unlockedModuleIds: [moduleId, 'another-course-module'],
        passedExerciseModuleIds: [moduleId],
      },
    })
    expect(result).toEqual({
      modules: [{ id: moduleId, name: pythonCourse.modules[0]!.name, state: 'mastered', mastery: 0.87 }],
      masteryThreshold: 0.8, maximum: 1,
    })
  })
})

function model(output?: unknown): AnalysisModel {
  return vi.fn<AnalysisModel>(async context => ({
    output: output ?? {
      mistakes: [{ evidenceRef: context.evidenceRef, errorKind: 'logic', observation, confidence: 'high' }],
      pattern: 'new',
      suggestedFocus: 'concept',
    },
    tokens: { input: 10, output: 5 },
  }))
}

function setup(analyse: AnalysisModel = model(), submissions: SubmissionStore = createMemorySubmissionStore()) {
  const runs: MistakeAnalysisRun[] = []
  const analysisRuns = { record: async (run: MistakeAnalysisRun) => { runs.push(run) } }
  const recordDecision = vi.fn<NonNullable<AnalysisRequest['recordDecision']>>(async () => {})
  return {
    coLearner: createCoLearner({ analyse, analysisRuns, submissions }),
    submissions,
    analyse,
    runs,
    recordDecision,
    request: { turnId: 'turn-1', weakSpotCount: 1, recordDecision },
  }
}

async function storedSubmission(submissions: SubmissionStore, ownerId = studentId, storedModuleId = moduleId, exerciseId = exercise.id) {
  return submissions.record({
    studentId: ownerId, moduleId: storedModuleId, exerciseId,
    code: 'def hello(name):\n    return name', results: [failedTest], outcome: 'failed', message: null,
  })
}

const evidenceCases: { name: string, source: string, build: (submissions: SubmissionStore) => Promise<EvidenceAnalysis> }[] = [
  {
    name: 'a failed Submission',
    source: 'submission',
    build: async submissions => ({ source: 'submission', evidenceRef: (await storedSubmission(submissions)).id }),
  },
  {
    name: 'a failed Run',
    source: 'run',
    build: async () => ({
      proof: { id: 'run-1', studentId, courseId, moduleId, source: 'run', exerciseId: exercise.id, outcome: 'error' },
      error: { type: 'NameError', message: 'A name was not defined.' },
    }),
  },
  {
    name: 'a wrong Quiz answer',
    source: 'quiz_answer',
    build: async () => ({
      proof: { id: 'quiz-1', studentId, courseId, moduleId, source: 'quiz_answer', questionId: question.id, choice: 0, correct: false },
      question,
    }),
  },
]

describe('Co-learner component', () => {
  it.each(evidenceCases)('turns $name into a checked analysis, a run log entry and a decision', async ({ source, build }) => {
    const turn = setup()
    const analysis = await turn.coLearner.analyseEvidence(scope, await build(turn.submissions), turn.request)

    expect(analysis).toMatchObject({ mistakes: [{ observation }], suggestedFocus: 'concept' })
    expect(turn.runs).toMatchObject([{ source, studentId, courseId, moduleId, outcome: 'ok', verdict: 'allow', tokens: { input: 10, output: 5 } }])
    expect(turn.recordDecision).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ decision: 'allow', analysis }))
  })

  it('records a timeout and writes no decision', async () => {
    vi.useFakeTimers()
    try {
      const turn = setup(vi.fn<AnalysisModel>(() => new Promise(() => {})))
      const pending = turn.coLearner.analyseEvidence(scope, await evidenceCases[0]!.build(turn.submissions), turn.request)
      await vi.advanceTimersByTimeAsync(5_000)

      expect(await pending).toBeNull()
      expect(turn.runs).toMatchObject([{ outcome: 'timeout', verdict: null, analysis: null }])
      expect(turn.recordDecision).not.toHaveBeenCalled()
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('records a block when the model names other evidence', async () => {
    const turn = setup(model({ mistakes: [{ evidenceRef: 'other-reference', errorKind: 'logic', observation, confidence: 'high' }], pattern: null, suggestedFocus: 'none' }))
    const analysis = await turn.coLearner.analyseEvidence(scope, await evidenceCases[0]!.build(turn.submissions), turn.request)

    expect(analysis).toBeNull()
    expect(turn.runs).toMatchObject([{ outcome: 'blocked', verdict: 'block', analysis: null }])
    expect(turn.recordDecision).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ decision: 'block' }))
  })

  it('refuses a Submission owned by another student without calling the model', async () => {
    const submissions = createMemorySubmissionStore()
    const turn = setup(model(), submissions)
    const evidence = { source: 'submission' as const, evidenceRef: (await storedSubmission(submissions, 'other-student')).id }

    expect(await turn.coLearner.analyseEvidence(scope, evidence, turn.request)).toBeNull()
    expect(turn.analyse).not.toHaveBeenCalled()
    expect(turn.runs).toEqual([])
  })

  it.each(['module', 'exercise'])('refuses a Submission from another %s without calling the model', async field => {
    const submissions = createMemorySubmissionStore()
    const turn = setup(model(), submissions)
    const stored = field === 'module'
      ? await storedSubmission(submissions, studentId, 'loops')
      : await storedSubmission(submissions, studentId, moduleId, 'join_words')

    expect(await turn.coLearner.analyseEvidence(scope, { source: 'submission', evidenceRef: stored.id }, turn.request)).toBeNull()
    expect(turn.analyse).not.toHaveBeenCalled()
    expect(turn.runs).toEqual([])
  })

  it.each(['student', 'course', 'module', 'exercise'])('refuses Activity evidence from another %s without calling the model', async field => {
    const turn = setup()
    const proof = { id: `${field}-1`, studentId, courseId, moduleId, source: 'run' as const, exerciseId: exercise.id, outcome: 'error' as const }
    const mismatched = {
      studentId: field === 'student' ? 'other-student' : studentId,
      courseId: field === 'course' ? 'other_course' : courseId,
      moduleId: field === 'module' ? 'loops' : moduleId,
      exerciseId: field === 'exercise' ? 'join_words' : exercise.id,
    }

    const analysis = await turn.coLearner.analyseEvidence(scope, { proof: { ...proof, ...mismatched }, error: { type: null, message: 'A name was not defined.' } }, turn.request)
    expect(analysis).toBeNull()
    expect(turn.analyse).not.toHaveBeenCalled()
    expect(turn.runs).toEqual([])
  })

  it('yields no observations for a chat message with no mistakes', async () => {
    const turn = setup(model({ mistakes: [], pattern: null, suggestedFocus: 'none' }))
    const message = { source: 'student_message' as const, id: 'message-1', studentId, courseId, moduleId, exerciseId: exercise.id }

    const analysis = await turn.coLearner.analyseMessage(scope, { message, time: new Date().toISOString(), text: 'Is this right?' }, turn.request)
    expect(analysis).toBeNull()
    expect(turn.runs).toMatchObject([{ source: 'student_message', outcome: 'blocked', analysis: null }])
  })

  it('keeps one Planning brief finding per record', () => {
    const input: PlanningBriefInput = {
      modules: [{ id: moduleId, name: 'Hello Python', exercises: [{ id: exercise.id, title: exercise.title }], quiz: [{ id: question.id, prompt: question.prompt }] }],
      weakSpots: [{ moduleId, targets: [{ kind: 'exercise', id: exercise.id }] }],
      quizAnswers: [{ moduleId, questionId: question.id, correct: false }],
      masteries: [],
      masteryThreshold: 0.95,
      approaches: [{ moduleId, exerciseId: exercise.id }],
    }

    const brief = planningBrief(scope, input)
    expect(brief.findings.map(finding => finding.id)).toEqual([
      `mistake:${moduleId}:exercise:${exercise.id}`,
      `quiz:${moduleId}:question:${question.id}`,
    ])
    expect(brief.records).toEqual([`exercise:${exercise.id}`, `question:${question.id}`])
  })
})

function checkedChat(evidenceRef: string, checkedAt: string, recordModuleId = moduleId, recordExerciseId = exercise.id): CheckedChatAnalysis {
  return {
    evidenceRef,
    moduleId: recordModuleId,
    exerciseId: recordExerciseId,
    time: checkedAt,
    checkedAt,
    analysis: {
      mistakes: [{ evidenceRef, errorKind: 'logic', observation, confidence: 'high' }],
      pattern: 'new',
      suggestedFocus: 'concept',
    },
  }
}

function analysisRunsWith(chats: readonly CheckedChatAnalysis[]): MistakeAnalysisStore {
  return { record: vi.fn(async () => {}), checkedChat: vi.fn(async () => chats) }
}

function briefFor(): PlanningBrief {
  return planningBrief(scope, {
    modules: [{ id: moduleId, name: 'Hello Python', exercises: [{ id: exercise.id, title: exercise.title }], quiz: [{ id: question.id, prompt: question.prompt }] }],
    weakSpots: [{ moduleId, targets: [{ kind: 'exercise', id: exercise.id }] }],
    quizAnswers: [],
    masteries: [],
    masteryThreshold: 0.95,
    approaches: [],
  })
}

describe('Co-learner Learning context', () => {
  it('builds the version 1 context from the student\'s records', async () => {
    const submissions = createMemorySubmissionStore()
    await storedSubmission(submissions)
    await storedSubmission(submissions)
    const quizAnswers = createMemoryQuizAnswerStore()
    await quizAnswers.record({ studentId, moduleId, questionId: question.id, choice: 0, correct: false })
    const chats = [
      checkedChat('message-1', '2026-12-01T10:00:00.000Z'),
      checkedChat('message-2', '2026-12-02T10:00:00.000Z'),
      checkedChat('message-elsewhere', '2026-12-03T10:00:00.000Z', moduleId, 'join_words'),
    ]
    const analysis = { mistakes: [{ evidenceRef: 'this-turn', errorKind: 'logic' as const, observation, confidence: 'high' as const }], pattern: 'new' as const, suggestedFocus: 'concept' as const }
    const brief = briefFor()

    const context = await setup().coLearner.learningContext(scope, {
      course: pythonCourse,
      sources: { submissions, quizAnswers, analysisRuns: analysisRunsWith(chats) },
      mistakeAnalysis: analysis,
      planningBrief: brief,
    })

    expect(context.contractVersion).toBe(1)
    expect(context.learningPattern.weakSpots).toContainEqual(expect.objectContaining({ moduleId }))
    expect(context.earlierMessageAnalyses).toEqual([chats[1]!.analysis, chats[0]!.analysis])
    expect(context.earlierQuizAnswers).toEqual([{
      questionId: question.id,
      prompt: question.prompt,
      choice: 0,
      correctIndex: question.correctIndex,
      correct: false,
      explanation: question.explanation,
      feedback: question.choiceFeedback?.[0] ?? null,
    }])
    expect(context.mistakeAnalysis).toBe(analysis)
    expect(context.analysisUnavailable).toBe(false)
    expect(context.planningBrief).toBe(brief)
  })

  it('keeps other students\' and other courses\' records out of the context', async () => {
    const quizAnswers = createMemoryQuizAnswerStore()
    await quizAnswers.record({ studentId: 'other-student', moduleId, questionId: question.id, choice: 0, correct: false })
    const checkedChatStore = vi.fn(async (ownerId: string, ownerCourseId: string) =>
      ownerId === 'other-student' || ownerCourseId === 'other_course'
        ? [checkedChat('message-1', '2026-12-01T10:00:00.000Z')]
        : [])
    const analysisRuns: MistakeAnalysisStore = { record: vi.fn(async () => {}), checkedChat: checkedChatStore }

    const context = await learningContext(scope, { course: pythonCourse, sources: { quizAnswers, analysisRuns } })

    expect(context.earlierMessageAnalyses).toEqual([])
    expect(context.earlierQuizAnswers).toEqual([])
    expect(context.learningPattern.weakSpots).toEqual([])
    expect(checkedChatStore).toHaveBeenCalledWith(studentId, courseId, expect.any(AbortSignal))
  })

  it('leaves the answer given this turn out of the earlier quiz answers', async () => {
    const quizAnswers = createMemoryQuizAnswerStore()
    await quizAnswers.record({ studentId, moduleId, questionId: question.id, choice: 0, correct: false })
    await quizAnswers.record({ studentId, moduleId, questionId: content.quiz[1].id, choice: 1, correct: true })

    const context = await learningContext(scope, {
      course: pythonCourse,
      sources: { quizAnswers },
      excludeQuizQuestionId: question.id,
    })

    expect(context.earlierQuizAnswers.map(answer => answer.prompt)).toEqual([content.quiz[1].prompt])
  })

  it('leaves the message analysed this turn out of the earlier analyses', async () => {
    const chats = [
      checkedChat('message-1', '2026-12-01T10:00:00.000Z'),
      checkedChat('message-2', '2026-12-02T10:00:00.000Z'),
    ]

    const context = await learningContext(scope, {
      course: pythonCourse,
      sources: { analysisRuns: analysisRunsWith(chats) },
      excludeMessageId: 'message-1',
    })

    expect(context.earlierMessageAnalyses).toEqual([chats[1]!.analysis])
  })

  it('yields no earlier analyses when the checked-chat read runs past its limit', async () => {
    vi.useFakeTimers()
    try {
      const analysisRuns: MistakeAnalysisStore = {
        record: vi.fn(async () => {}),
        checkedChat: vi.fn((_ownerId: string, _courseId: string, signal: AbortSignal) => new Promise<never>((_, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')))
        })),
      }
      const pending = learningContext(scope, { course: pythonCourse, sources: { analysisRuns } })
      await vi.advanceTimersByTimeAsync(1_000)

      expect((await pending).earlierMessageAnalyses).toEqual([])
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('matches earlier quiz answers by question id when two questions share a prompt', async () => {
    const twinCourse = structuredClone(pythonCourse)
    const twinModule = twinCourse.studyModules.find(module => module.id === moduleId)!
    const [first, second, third] = twinModule.quiz
    second!.prompt = first!.prompt
    third!.prompt = first!.prompt
    const quizAnswers = createMemoryQuizAnswerStore()
    await quizAnswers.record({ studentId, moduleId, questionId: second!.id, choice: 1, correct: false })
    await quizAnswers.record({ studentId, moduleId, questionId: first!.id, choice: 2, correct: true })

    const context = await learningContext(scope, { course: twinCourse, sources: { quizAnswers } })

    expect(context.earlierQuizAnswers.map(answer => [answer.questionId, answer.choice, answer.correctIndex])).toEqual([
      [first!.id, 2, first!.correctIndex],
      [second!.id, 1, second!.correctIndex],
    ])
    expect(context.earlierQuizAnswers.some(answer => answer.questionId === third!.id)).toBe(false)
  })

  it('tags each failure behind a weak spot verified or provisional by its source', async () => {
    const submissions = createMemorySubmissionStore()
    await storedSubmission(submissions)
    const quizAnswers = createMemoryQuizAnswerStore()
    await quizAnswers.record({ studentId, moduleId, questionId: question.id, choice: 0, correct: false })
    const chats = [checkedChat('message-1', '2020-01-01T10:00:00.000Z')]

    const context = await learningContext(scope, {
      course: pythonCourse,
      sources: { submissions, quizAnswers, analysisRuns: analysisRunsWith(chats) },
    })

    const spot = context.learningPattern.weakSpots.find(item => item.moduleId === moduleId)!
    expect(spot.count).toBe(3)
    const failures = context.weakSpotFailures ?? []
    expect(failures).toHaveLength(spot.count)
    expect(failures).toContainEqual(expect.objectContaining({ target: { kind: 'exercise', id: exercise.id }, time: '2020-01-01T10:00:00.000Z', provenance: 'provisional' }))
    expect(failures.filter(failure => failure.provenance === 'verified').map(failure => failure.target.kind).sort()).toEqual(['exercise', 'question'])
    expect(context.contractVersion).toBe(1)
  })

  it('tags no failures from another student or another course', async () => {
    const submissions = createMemorySubmissionStore()
    await storedSubmission(submissions, 'other-student')
    await storedSubmission(submissions, 'other-student')
    const quizAnswers = createMemoryQuizAnswerStore()
    await quizAnswers.record({ studentId: 'other-student', moduleId, questionId: question.id, choice: 0, correct: false })
    const analysisRuns = analysisRunsWith([])
    const otherCourse = vi.fn(async (ownerId: string, ownerCourseId: string) =>
      ownerCourseId === courseId ? [] : [checkedChat('m', '2026-12-01T10:00:00.000Z'), checkedChat('n', '2026-12-02T10:00:00.000Z')])
    analysisRuns.checkedChat = otherCourse

    const context = await learningContext(scope, { course: pythonCourse, sources: { submissions, quizAnswers, analysisRuns } })

    expect(context.weakSpotFailures).toEqual([])
    expect(context.learningPattern.weakSpots).toEqual([])
  })
})
