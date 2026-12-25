import { describe, expectTypeOf, it } from 'vitest'
import { decide, type CourseScope, type TurnSnapshot } from '../../server/verify-shield'
import type { VerifyShieldRuleSettings } from '../../shared/verify-shield-rules'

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
      ruleSettings: VerifyShieldRuleSettings
      failedTest: boolean
      wrongQuizAnswer: boolean
      highestHintRung: number
      planCandidates: readonly { moduleId: string, kind: string, ref: string, factId: string }[]
      supportSign: boolean
      studyStepModuleId: string | null
      briefFindings: readonly { id: string, record: string, moduleId: string }[]
      briefRecords: readonly string[]
    }>()
  })

  it('requires the course scope', () => {
    expectTypeOf(decide).parameter(3).toEqualTypeOf<CourseScope>()
  })
})
