import type { DailyPlan } from '../daily-plan'

// One plan per student and day in a course, written once and never changed (ADR 0028).
export interface DailyPlanStore {
  forDay: (studentId: string, day: string) => Promise<DailyPlan | null>
  // Keeps the first plan of the day and returns the one stored, so two requests at once agree.
  // The store stamps `createdAt`, as the database clock does for a stored row.
  add: (studentId: string, plan: NewDailyPlan) => Promise<DailyPlan>
}

export type NewDailyPlan = Omit<DailyPlan, 'createdAt'>

export function createMemoryDailyPlanStore(now: () => Date = () => new Date()): DailyPlanStore {
  const plans = new Map<string, DailyPlan>()
  return {
    async forDay(studentId, day) {
      return structuredClone(plans.get(`${studentId}\n${day}`) ?? null)
    },
    async add(studentId, plan) {
      const key = `${studentId}\n${plan.day}`
      const stored = plans.get(key) ?? structuredClone({ ...plan, createdAt: now().toISOString() })
      plans.set(key, stored)
      return structuredClone(stored)
    },
  }
}
