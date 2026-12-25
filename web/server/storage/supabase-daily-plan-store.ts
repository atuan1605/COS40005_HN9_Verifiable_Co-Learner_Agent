import { createClient } from '@supabase/supabase-js'
import type { DailyPlan, DailyPlanStep } from '../daily-plan'
import type { DailyPlanStore } from './daily-plan-store'

export const dailyPlanColumns = 'day, steps, source, decision_turn_id, created_at'

const studentIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Postgres raises this on a unique-constraint violation.
const uniqueViolation = '23505'

// Scoped to one course: it reads and writes only that course's rows.
export function createSupabaseDailyPlanStore(options: {
  url: string
  secretKey: string
  courseId: string
}): DailyPlanStore {
  const supabase = createClient(options.url, options.secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  async function forDay(studentId: string, day: string): Promise<DailyPlan | null> {
    if (!studentIdPattern.test(studentId)) return null
    const result = await supabase
      .from('daily_plans')
      .select(dailyPlanColumns)
      .eq('course_id', options.courseId)
      .eq('student_id', studentId)
      .eq('day', day)
      .maybeSingle()
    if (result.error) throw new Error(result.error.message)
    return result.data ? presentDailyPlan(result.data) : null
  }

  return {
    forDay,
    async add(studentId, plan) {
      const result = await supabase.from('daily_plans').insert({
        student_id: studentId,
        course_id: options.courseId,
        day: plan.day,
        steps: plan.steps,
        source: plan.source,
        decision_turn_id: plan.decisionTurnId,
      }).select(dailyPlanColumns).single()
      if (!result.error) return presentDailyPlan(result.data)
      // Another request stored today's plan first: that one stands.
      const winner = result.error.code === uniqueViolation ? await forDay(studentId, plan.day) : null
      if (winner) return winner
      throw new Error(result.error.message)
    },
  }
}

export interface DailyPlanRow {
  day: string
  steps: unknown
  source: string
  decision_turn_id: string | null
  created_at: string
}

export function presentDailyPlan(row: DailyPlanRow): DailyPlan {
  return {
    day: row.day,
    // Written only by this server; a step the course no longer has is left out where it is shown.
    steps: row.steps as DailyPlanStep[],
    source: row.source === 'teacher' ? 'teacher' : 'fallback',
    decisionTurnId: row.decision_turn_id,
    createdAt: row.created_at,
  }
}
