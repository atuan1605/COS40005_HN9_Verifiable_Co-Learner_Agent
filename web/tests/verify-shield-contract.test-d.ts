import { describe, expectTypeOf, it } from 'vitest'
import { decide, type CourseScope, type TurnSnapshot } from '../server/verify-shield'

// Leaving a snapshot field or the course scope out would silently skip a rule
// (or leave a gap in the decision log),
// so the type checker refuses it instead.
describe('VerifyShield snapshot contract', () => {
  it('requires every field the VerifyShield knows', () => {
    expectTypeOf<TurnSnapshot>().toEqualTypeOf<{
      moduleId: string
      exerciseId: string
      masteries: readonly { moduleId: string, mastery: number }[]
      unlockedModuleIds: readonly string[]
      studentMessage: string
      verifyShieldOn: boolean
      failedTest: boolean
      wrongQuizAnswer: boolean
      highestHintRung: number
      planTargets: {
        materials: number
        exerciseIds: readonly string[]
        questionIds: readonly string[]
        misconceptionIds: readonly string[]
      }
      weakSpotMisconceptionIds: readonly string[]
      planInForce: boolean
      planTriggers: readonly string[]
      approachAwaitingTry: boolean
      studyStepModuleId: string | null
    }>()
  })

  it('requires the course scope', () => {
    expectTypeOf(decide).parameter(3).toEqualTypeOf<CourseScope>()
  })
})
