import { describe, expect, it, vi } from 'vitest'
import { createFakeAgents } from '../support/fake-agents'
import { createMemoryActivityLog } from '../../server/activity-recorder'
import { createCoLearner, type AnalysisModel } from '../../server/co-learner'
import { handleAgentRuns } from '../../server/admin/agent-runs'
import { createFakeSandbox } from '../../server/sandbox'
import { createMemoryCoLearnerRunLog } from '../../server/storage/co-learner-run-log'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryDecisionLogStore } from '../../server/storage/decision-log'
import { createMemoryDailyPlanStore } from '../../server/storage/daily-plan-store'
import type { MistakeAnalysisRun } from '../../server/storage/mistake-analysis-store'
import { createMemoryCourseStore } from '../../server/storage/course-store'
import { createMemoryInterviewUsageLog } from '../../server/storage/interview-usage-log'
import { createMemoryAssistantUsageLog } from '../../server/storage/assistant-usage-log'
import { createMemorySubmissionStore } from '../../server/storage/submission-store'
import { createMemoryTeacherRunLog } from '../../server/storage/teacher-run-log'
import { streamTurn } from '../support/memory-turn'
import { checkMistakeAnalysis } from '../../server/verify-shield'

const studentId = '6f1b0c1e-3333-4333-8333-333333333333'
const failedTest = { name: 'greeting for An', passed: false, expected: 'Hello, An', actual: 'An' }
const observation = 'The greeting omits the expected opening words.'

function submit(analyse: AnalysisModel, teacher = createFakeAgents({
  proposal: { type: 'explain_mistake', scope: 'getting_started' },
  text: 'Check the beginning of the greeting.',
})) {
  const decisions = createMemoryDecisionLogStore()
  const teacherRuns = createMemoryTeacherRunLog()
  const runs: MistakeAnalysisRun[] = []
  const submissions = createMemorySubmissionStore()
  const analysisRuns = { async record(run: MistakeAnalysisRun) { runs.push(run) } }
  const coLearner = createCoLearner({ analyse, analysisRuns, submissions })
  const events = Array.fromAsync(streamTurn({ sessionStudentId: studentId, body: {
    event: 'submission', code: 'def hello(name):\n    return name', results: [failedTest],
  } }, createMemoryConversationStore({ [studentId]: 'An' }), {
    ...teacher,
    teacher: { ...teacher.teacher, takeUsage: vi.fn(() => ({ input: 300, output: 40 })) },
  }, {
    sandbox: createFakeSandbox({ outcome: 'checked', results: [failedTest] }),
    submissions,
    analysisRuns,
    coLearner,
    dailyTurns: { take: async () => true },
    decisions,
    teacherRuns,
  }))
  return { events, decisions, teacherRuns, runs }
}

describe('the Co-learner as an agent', () => {
  it('records the VerifyShield check on its analysis as a Co-learner decision, with the rule checks', async () => {
    const turn = submit(async ({ evidenceRef }) => ({
      output: { mistakes: [{ evidenceRef, errorKind: 'logic', observation, confidence: 'high' }], pattern: 'new', suggestedFocus: 'concept' },
      tokens: { input: 100, output: 23 },
      raw: '{"mistakes":["raw"]}',
    }))
    await turn.events

    const coLearner = (await turn.decisions.list()).filter(decision => decision.agent === 'co_learner')
    expect(coLearner).toHaveLength(1)
    expect(coLearner[0]).toMatchObject({
      outcome: 'ruled', proposedMove: 'mistake_analysis', proposedScope: 'getting_started',
      verdict: 'allow', ruledMove: 'mistake_analysis', ruleId: 'analysis_observations', reasonCode: 'all_observations_passed',
      ruleChecks: [
        { ruleId: 'analysis_evidence', passed: true, reasonCode: 'evidence_matches' },
        { ruleId: 'analysis_schema', passed: true, reasonCode: 'schema_valid' },
        { ruleId: 'analysis_observations', passed: true, reasonCode: 'all_observations_passed' },
      ],
      toolTrace: [],
    })
    await expect(turn.decisions.list({ verdict: 'trim' })).resolves.toEqual([])
    expect(turn.runs[0]?.rawOutput).toBe('{"mistakes":["raw"]}')
  })

  it('records a block that names the rule which refused the analysis, and keeps the raw output', async () => {
    const turn = submit(async () => ({ output: { not: 'an analysis' }, tokens: { input: 10, output: 5 } }))
    await turn.events

    const [decision] = (await turn.decisions.list()).filter(item => item.agent === 'co_learner')
    expect(decision).toMatchObject({ verdict: 'block', ruledMove: null, ruleId: 'analysis_schema', reasonCode: 'schema_invalid' })
    expect(turn.runs[0]).toMatchObject({ outcome: 'blocked', verdict: 'block', analysis: null, rawOutput: '{"not":"an analysis"}' })
  })

  it('records no decision when the model timed out or failed, since nothing was ruled', async () => {
    const turn = submit(async () => {
      throw new Error('The provider failed.')
    })
    await turn.events

    expect((await turn.decisions.list()).filter(item => item.agent === 'co_learner')).toEqual([])
    expect(turn.runs[0]).toMatchObject({ verdict: null, rawOutput: null })
  })

  it('names the deciding rule in every verdict of the analysis check', () => {
    const scope = {
      studentId, moduleId: 'loops', exerciseId: 'sum', referenceSolution: 'total = 0',
      evidence: { id: 's1', studentId: 'someone-else', moduleId: 'loops', exerciseId: 'sum', outcome: 'failed' as const, results: [failedTest] },
    }
    expect(checkMistakeAnalysis({}, scope)).toEqual({
      decision: 'block', analysis: null,
      checks: [{ ruleId: 'analysis_evidence', passed: false, reasonCode: 'evidence_mismatch' }],
    })
  })

  it('keeps the Planning brief on the decision that wrote it, and no brief on the decisions that did not', async () => {
    const decisions = createMemoryDecisionLogStore()
    const activity = createMemoryActivityLog()
    for (let count = 0; count < 2; count += 1) {
      await activity.record({
        studentId,
        courseId: 'intro_python',
        type: 'run_finished',
        payload: { exerciseId: 'say_hello', outcome: 'failed' },
      })
    }
    const teacher = createFakeAgents({
      proposal: { type: 'answer_question', scope: 'getting_started' },
      text: 'Start with the materials.',
      plan: { type: 'propose_plan', steps: [{ moduleId: 'getting_started', kind: 'materials', ref: '' }] },
    })
    await Array.fromAsync(streamTurn({ sessionStudentId: studentId, body: { event: 'daily_plan' } },
      createMemoryConversationStore({ [studentId]: 'An' }), teacher, {
        dailyPlans: createMemoryDailyPlanStore(), activity, decisions,
      }))

    const recorded = await decisions.list()
    const brief = recorded.find(decision => decision.proposedMove === 'planning_brief')
    expect(brief).toMatchObject({
      agent: 'co_learner',
      moduleId: 'getting_started',
      verdict: 'allow',
      ruledMove: 'planning_brief',
      ruleId: 'planning_brief_records',
      reasonCode: 'BRIEF_FROM_RECORDS',
      toolTrace: [],
      brief: {
        findings: expect.arrayContaining([expect.objectContaining({ id: 'mistake:getting_started:exercise:say_hello', moduleId: 'getting_started' })]),
        records: expect.arrayContaining(['exercise:say_hello']),
      },
    })
    expect(recorded.find(decision => decision.proposedMove === 'propose_plan')).not.toHaveProperty('brief')
  })
})

describe('the Teacher run log', () => {
  it('records one run per proposing turn with its tokens, outcome and verdict', async () => {
    const turn = submit(async ({ evidenceRef }) => ({
      output: { mistakes: [{ evidenceRef, errorKind: 'logic', observation, confidence: 'high' }], pattern: null, suggestedFocus: 'none' },
      tokens: { input: 1, output: 1 },
    }))
    await turn.events

    expect(turn.teacherRuns.runs).toEqual([expect.objectContaining({
      studentId, moduleId: 'getting_started', phase: 'turn', outcome: 'ok', verdict: 'allow',
      tokens: { input: 300, output: 40 },
    })])
  })

  it('records a failed run when the Teacher\'s call fails', async () => {
    const turn = submit(async () => ({ output: null, tokens: { input: null, output: null } }), createFakeAgents({
      proposal: { type: 'answer_question', scope: 'getting_started' }, fail: 'propose',
    }))
    await turn.events

    expect(turn.teacherRuns.runs).toMatchObject([{ phase: 'turn', outcome: 'failed', verdict: null }])
  })

  it('records the run that introduces a module on the first visit, whether it speaks or fails', async () => {
    const open = async (fail?: 'propose') => {
      const teacherRuns = createMemoryTeacherRunLog()
      const decisions = createMemoryDecisionLogStore()
      const { teacher, ...agents } = createFakeAgents({
        proposal: { type: 'explain_concept', scope: 'getting_started' }, text: 'Python runs one line at a time.', fail,
      })
      await Array.fromAsync(streamTurn({ sessionStudentId: studentId, body: { event: 'open' } },
        createMemoryConversationStore({ [studentId]: 'An' }),
        { ...agents, teacher: { ...teacher, takeUsage: () => ({ input: 120, output: 15 }) } }, { teacherRuns, decisions }))
      return { runs: teacherRuns.runs, decisions: await decisions.list() }
    }

    const spoken = await open()
    expect(spoken.runs).toMatchObject([{
      studentId, moduleId: 'getting_started', phase: 'turn', outcome: 'ok', verdict: 'allow', tokens: { input: 120, output: 15 },
    }])
    // The run and the decision it was ruled by name the same turn.
    expect(spoken.runs[0]?.turnId).toBe(spoken.decisions[0]?.turnId)
    expect((await open('propose')).runs).toMatchObject([{ phase: 'turn', outcome: 'failed', verdict: null }])
  })
})

describe('the administrator\'s Agents page', () => {
  it('returns both agents\' runs and totals, with the Co-learner\'s raw output and no student', async () => {
    const teacherRuns = createMemoryTeacherRunLog([{
      turnId: 't1', studentId, courseId: 'intro_python', moduleId: 'getting_started', phase: 'turn',
      startedAt: '2026-12-01T08:00:00Z', modelMs: 1500, tokens: { input: 300, output: 40 }, outcome: 'failed', verdict: null,
    }])
    const coLearnerRuns = createMemoryCoLearnerRunLog([{
      turnId: 'c1', courseId: 'intro_python', source: 'submission', moduleId: 'retired_module',
      startedAt: '2026-12-01T08:00:01Z', modelMs: 900, verificationMs: 2, tokens: { input: 80, output: 20 },
      outcome: 'blocked', verdict: 'block', rawOutput: '{"raw":true}',
    }])
    const response = await handleAgentRuns({
      email: 'owner@example.com', adminEmails: 'owner@example.com',
      teacherRuns, coLearnerRuns, courses: createMemoryCourseStore(), interviews: createMemoryInterviewUsageLog(), assistantUsage: createMemoryAssistantUsageLog(),
      now: () => new Date('2026-12-02T00:00:00Z'),
    })

    expect(response.teacherRuns.runs).toEqual([expect.objectContaining({ turnId: 't1', outcome: 'failed', moduleName: 'Getting Started with Programming and Python' })])
    expect(response.teacherRuns.runs[0]).not.toHaveProperty('studentId')
    expect(response.teacherRuns.totals.lastThirtyDays).toEqual({ runs: 1, failed: 1, stepCap: 0, inputTokens: 300, outputTokens: 40 })
    // A module the course no longer lists keeps its id.
    expect(response.coLearnerRuns.runs[0]).toMatchObject({ turnId: 'c1', moduleName: 'retired_module', rawOutput: '{"raw":true}' })
  })
})
