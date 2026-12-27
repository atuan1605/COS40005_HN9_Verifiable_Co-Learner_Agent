import type { AdminAgentRuns } from '../../shared/admin'
import type { AssistantUsageLog } from '../storage/assistant-usage-log'
import type { CoLearnerRunLog } from '../storage/co-learner-run-log'
import type { CourseStore } from '../storage/course-store'
import type { InterviewUsageLog } from '../storage/interview-usage-log'
import type { TeacherRunLog } from '../storage/teacher-run-log'
import { requireProductOwner, type AdministratorCaller } from './administrator'
import { moduleNamer } from './module-names'

const runsShown = 200
const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000

export interface AgentRunsRequest extends AdministratorCaller {
  teacherRuns: TeacherRunLog
  coLearnerRuns: CoLearnerRunLog
  interviews: InterviewUsageLog
  assistantUsage: AssistantUsageLog
  courses: CourseStore
  // Set by tests; the last 30 days end here.
  now?: () => Date
}

// Each agent's runs across every student, for cost and failures (ADR 0014).
export async function handleAgentRuns(request: AgentRunsRequest): Promise<AdminAgentRuns> {
  requireProductOwner(request)
  const now = request.now?.() ?? new Date()
  const monthAgo = new Date(now.getTime() - thirtyDaysMs).toISOString()
  const [teacherRuns, coLearnerRuns, allTime, lastThirtyDays, assistant] = await Promise.all([
    runOverview(request.teacherRuns, request.courses, now),
    runOverview(request.coLearnerRuns, request.courses, now),
    request.interviews.totals(null),
    request.interviews.totals(monthAgo),
    assistantTotals(request.assistantUsage, monthAgo),
  ])
  return { teacherRuns, coLearnerRuns, interviewer: { totals: { allTime, lastThirtyDays } }, assistant }
}

// The rest of the page still shows when these cannot be read, as before their migration runs.
async function assistantTotals(usage: AssistantUsageLog, monthAgo: string): Promise<AdminAgentRuns['assistant']> {
  try {
    const [allTime, lastThirtyDays] = await Promise.all([usage.totals(null), usage.totals(monthAgo)])
    return { totals: { allTime, lastThirtyDays } }
  }
  catch (error) {
    console.error('Could not read the Assistant\'s usage:', error instanceof Error ? error.message : error)
    return null
  }
}

// An agent's newest runs, each with its module's name, and the totals over every run and over the
// last 30 days, summed by the store rather than over the listed rows. No student is read: a
// student's runs are on their review, which writes the staff access log.
async function runOverview<Row extends { courseId: string, moduleId: string }, Totals>(
  log: { latest: (limit: number) => Promise<Row[]>, totals: (since: string | null) => Promise<Totals> },
  courses: CourseStore,
  now: Date,
): Promise<{ runs: (Row & { moduleName: string })[], totals: { allTime: Totals, lastThirtyDays: Totals } }> {
  const [rows, allTime, lastThirtyDays] = await Promise.all([
    log.latest(runsShown),
    log.totals(null),
    log.totals(new Date(now.getTime() - thirtyDaysMs).toISOString()),
  ])
  const nameOf = await moduleNamer(rows.map(row => row.courseId), courses)
  return {
    runs: rows.map(row => ({ ...row, moduleName: nameOf(row.courseId, row.moduleId) })),
    totals: { allTime, lastThirtyDays },
  }
}
