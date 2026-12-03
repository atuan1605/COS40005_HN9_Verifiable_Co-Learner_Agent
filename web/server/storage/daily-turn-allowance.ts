// How many turns a student may have in one calendar day in which an agent is asked to propose.
export const dailyProposingTurnLimit = 60

// How many Co-learner model calls a student may have on that same day.
// The benchmark runs scripted agents and records no model cost, so it does not
// justify a lower cap. 100 covers a full Teacher day plus analysis on turns
// where the Teacher does not propose. Zero allows none.
export const dailyCoLearnerCallLimit = 100

// One proposing turn, or one Co-learner call, reserved for a student on a calendar day (YYYY-MM-DD).
// True when this call is within the day's limit; false when the day is already full.
// The caller decides which calendar the day belongs to, and which limit applies.
export interface DailyTurnAllowance {
  take: (studentId: string, day: string) => Promise<boolean>
}

export function createMemoryDailyTurnAllowance(limit = dailyProposingTurnLimit): DailyTurnAllowance {
  const taken = new Map<string, number>()

  return {
    async take(studentId, day) {
      if (limit <= 0) return false
      const key = `${studentId}\0${day}`
      const count = taken.get(key) ?? 0
      if (count >= limit) return false
      taken.set(key, count + 1)
      return true
    },
  }
}
