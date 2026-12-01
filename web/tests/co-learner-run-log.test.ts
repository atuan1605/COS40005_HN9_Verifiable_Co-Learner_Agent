import { describe, expect, it } from 'vitest'
import { handleAdmin } from '../server/admin/handle-admin'
import { createMemoryCoLearnerRunLog, type CoLearnerRunLogRow } from '../server/storage/co-learner-run-log'
import { createMemoryCourseStore } from '../server/storage/course-store'
import { createMemoryModelSettingsStore } from '../server/storage/model-settings-store'
import { createMemoryStaffAccessLog } from '../server/storage/staff-access-log'

const adminEmails = 'owner@example.com'

const row = (turnId: string, overrides: Partial<CoLearnerRunLogRow>): CoLearnerRunLogRow => ({
  turnId,
  courseId: 'intro_python',
  source: 'submission',
  moduleId: 'loops',
  startedAt: '2026-11-19T08:00:00Z',
  modelMs: 1000,
  verificationMs: 5,
  tokens: { input: 800, output: 100 },
  outcome: 'ok',
  verdict: 'allow',
  ...overrides,
})

function read(email: string | null, runs = createMemoryCoLearnerRunLog([]), body: unknown = { event: 'coLearnerRuns' }) {
  const accessLog = createMemoryStaffAccessLog({})
  return {
    accessLog,
    answer: handleAdmin({
      email,
      adminEmails,
      env: { provider: 'fake', apiKey: '', baseUrl: '', modelName: '' },
      store: createMemoryModelSettingsStore(),
      courses: createMemoryCourseStore(),
      accessLog,
      coLearnerRuns: runs,
      body,
    }),
  }
}

describe('the administrator\'s Co-learner run log', () => {
  it('lists the latest runs, newest first, with stage timings, tokens, outcome and verdict', async () => {
    const runs = createMemoryCoLearnerRunLog([
      row('t1', {}),
      row('t2', { startedAt: '2026-11-19T09:00:00Z', source: 'quiz_answer', modelMs: 5000, tokens: { input: null, output: null }, outcome: 'timeout', verdict: null }),
    ])

    const { coLearnerRuns } = await read('owner@example.com', runs).answer

    expect(coLearnerRuns.runs).toEqual([
      {
        turnId: 't2', courseId: 'intro_python', source: 'quiz_answer', moduleId: 'loops', moduleName: 'Loops',
        startedAt: '2026-11-19T09:00:00Z', modelMs: 5000, verificationMs: 5, tokens: { input: null, output: null }, outcome: 'timeout', verdict: null,
      },
      {
        turnId: 't1', courseId: 'intro_python', source: 'submission', moduleId: 'loops', moduleName: 'Loops',
        startedAt: '2026-11-19T08:00:00Z', modelMs: 1000, verificationMs: 5, tokens: { input: 800, output: 100 }, outcome: 'ok', verdict: 'allow',
      },
    ])
  })

  it('totals the cost and the failures of the runs it lists', async () => {
    const runs = createMemoryCoLearnerRunLog([
      row('t1', {}),
      row('t2', { tokens: { input: 200, output: null } }),
      row('t3', { modelMs: 5000, tokens: { input: null, output: null }, outcome: 'timeout', verdict: null }),
      row('t4', { outcome: 'blocked', verdict: 'block' }),
    ])

    const { coLearnerRuns } = await read('owner@example.com', runs).answer

    expect(coLearnerRuns.totals).toEqual({ runs: 4, ok: 2, timeout: 1, blocked: 1, inputTokens: 1800, outputTokens: 200 })
  })

  it('shows no student, no analysis and no prompt, and writes no staff access entry', async () => {
    const { answer, accessLog } = read('owner@example.com', createMemoryCoLearnerRunLog([row('t1', {})]))

    const { coLearnerRuns } = await answer

    expect(Object.keys(coLearnerRuns.runs[0]!).sort()).toEqual([
      'courseId', 'modelMs', 'moduleId', 'moduleName', 'outcome', 'source', 'startedAt', 'tokens', 'turnId', 'verdict', 'verificationMs',
    ])
    expect(accessLog.rows).toEqual([])
  })

  it.each([
    { email: null, statusCode: 401 },
    { email: 'lecturer@example.com', statusCode: 403 },
    { email: 'an@example.com', statusCode: 403 },
  ])('refuses $email with $statusCode and reads no run', async ({ email, statusCode }) => {
    let read_ = false
    const runs = { async latest() {
      read_ = true
      return []
    } }

    await expect(read(email, runs).answer).rejects.toMatchObject({ statusCode })
    expect(read_).toBe(false)
  })

  it('reads no run for any other administrator call', async () => {
    let read_ = false
    const runs = { async latest() {
      read_ = true
      return []
    } }

    const answer = await read('owner@example.com', runs, { event: 'read' }).answer

    expect(read_).toBe(false)
    expect(answer.coLearnerRuns).toEqual({ runs: [], totals: { runs: 0, ok: 0, timeout: 0, blocked: 0, inputTokens: 0, outputTokens: 0 } })
  })
})
