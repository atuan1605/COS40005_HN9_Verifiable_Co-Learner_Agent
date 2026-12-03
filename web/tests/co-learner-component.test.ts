import { describe, expect, it, vi } from 'vitest'
import { pythonCourseSpec } from '../server/course'
import {
  createCoLearner,
  planningBrief,
  type AnalysisModel,
  type AnalysisRequest,
  type CoLearnerScope,
  type EvidenceAnalysis,
  type PlanningBriefInput,
} from '../server/co-learner'
import type { MistakeAnalysisRun } from '../server/storage/mistake-analysis-store'
import { createMemorySubmissionStore, type SubmissionStore } from '../server/storage/submission-store'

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
