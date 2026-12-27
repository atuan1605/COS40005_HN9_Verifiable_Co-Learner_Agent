import { readFile, readdir } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { handleAgentRuns } from '../../server/admin/agent-runs'
import { createMemoryAssistantUsageLog } from '../../server/storage/assistant-usage-log'
import { createMemoryCoLearnerRunLog } from '../../server/storage/co-learner-run-log'
import { createMemoryCourseStore } from '../../server/storage/course-store'
import { createInterviewUsageLogOnRpc, createMemoryInterviewUsageLog } from '../../server/storage/interview-usage-log'
import { createMemoryTeacherRunLog } from '../../server/storage/teacher-run-log'
import { emptyDatabase } from '../support/database'
import { rpcOn, supabaseStubs } from './pglite'

const now = () => new Date('2026-12-26T00:00:00.000Z')

describe('the Interviewer\'s cost on the Agents page', () => {
  it('counts the Interviews and their tokens, over the last 30 days and all time, naming no student', async () => {
    const response = await handleAgentRuns({
      email: 'owner@example.com',
      adminEmails: 'owner@example.com',
      teacherRuns: createMemoryTeacherRunLog(),
      coLearnerRuns: createMemoryCoLearnerRunLog([]),
      interviews: createMemoryInterviewUsageLog([
        { startedAt: '2026-12-25T00:00:00.000Z', inputTokens: 100, outputTokens: 10 },
        { startedAt: '2026-10-01T00:00:00.000Z', inputTokens: 200, outputTokens: 20 },
      ]),
      assistantUsage: createMemoryAssistantUsageLog(),
      courses: createMemoryCourseStore(),
      now,
    })
    expect(response.interviewer).toEqual({
      totals: {
        lastThirtyDays: { interviews: 1, inputTokens: 100, outputTokens: 10 },
        allTime: { interviews: 2, inputTokens: 300, outputTokens: 30 },
      },
    })
  })

  it('is summed by the database', async () => {
    const migrations = new URL('../../../supabase/migrations/', import.meta.url)
    const db = emptyDatabase()
    await db.exec(supabaseStubs)
    for (const name of (await readdir(migrations)).sort().filter(name => name.endsWith('.sql'))) {
      await db.exec(await readFile(new URL(name, migrations), 'utf8'))
    }
    const an = 'a11a11a1-1111-4111-8111-111111111111'
    await db.exec(`insert into auth.users (id, email) values ('${an}', 'an@example.com'); set role service_role`)
    const log = createInterviewUsageLogOnRpc(rpcOn(db))
    expect(await log.totals(null)).toEqual({ interviews: 0, inputTokens: 0, outputTokens: 0 })
    await db.exec(`insert into public.interviews (course_id, student_id, question_count, started_at, ended_at, end_reason, input_tokens, output_tokens)
      values ('intro_python', '${an}', 5, '2026-10-01', '2026-10-01', 'completed', 200, 20),
        ('intro_python', '${an}', 5, '2026-12-25', null, null, null, null)`)
    expect(await log.totals(null)).toEqual({ interviews: 2, inputTokens: 200, outputTokens: 20 })
    expect(await log.totals('2026-11-26T00:00:00.000Z')).toEqual({ interviews: 1, inputTokens: 0, outputTokens: 0 })
    await db.close()
  }, 60_000)
})
