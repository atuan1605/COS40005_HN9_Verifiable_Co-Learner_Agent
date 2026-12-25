import { describe, expectTypeOf, it } from 'vitest'
import type { Move } from '../../server/agents'
import type { ResponsePackage, ResponsePackageGate, ResponsePackageVerdict, Verdict, RuleCheck, TurnSnapshot, CourseScope } from '../../server/verify-shield'
import type { RoleTable } from '../../server/agents'
import { ruleResponsePackage } from '../../server/verify-shield'

// The Teacher's output contract, version 2: the Response package the VerifyShield rules once.
describe('Teacher output contract v2', () => {
  it('is the Response package: move, reply and reading suggestion', () => {
    expectTypeOf<ResponsePackage>().toEqualTypeOf<{
      move: { agent: 'teacher', move: Move } | null
      reply: string | null
      readingSuggestion: { passageId: string } | null
    }>()
  })

  it('is ruled against the turn snapshot, course scope, passages handed on, reference solution, exercise text and correct Quiz option', () => {
    expectTypeOf<ResponsePackageGate>().toEqualTypeOf<{
      snapshot: TurnSnapshot
      roleTable: RoleTable
      course: CourseScope
      handed: readonly string[]
      referenceSolution: string
      shownText: readonly string[]
      quizOption: { text: string, index: number } | null
      submissionStanding: 'passed' | 'failed' | 'none'
    }>()
    expectTypeOf(ruleResponsePackage).parameters.toEqualTypeOf<[ResponsePackage, ResponsePackageGate]>()
  })

  it('returns one verdict with its rule checks', () => {
    expectTypeOf<ResponsePackageVerdict>().toEqualTypeOf<{
      decision: 'allow' | 'block'
      move: Verdict | null
      readingSuggestion: (RuleCheck & { decision: 'allow' | 'block' }) | null
      ruleChecks: RuleCheck[]
    }>()
  })
})
