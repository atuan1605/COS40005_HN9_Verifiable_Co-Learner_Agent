import type { RoleTable } from '../agents'
import { checkReadingSuggestion } from './check-reading-suggestion'
import { checkSolutionDisclosure, type QuizOption } from './check-solution-disclosure'
import { decide, type CourseScope, type Proposal, type RuleCheck, type TurnSnapshot, type Verdict } from './decide'

// The Teacher's output contract, version 2 (ADR 0023): everything the Teacher proposes
// for a turn. A part the turn has not reached yet is null.
export interface ResponsePackage {
  move: Proposal | null
  reply: string | null
  readingSuggestion: { passageId: string } | null
}

// What the package is ruled against: the turn snapshot, the course scope, the passages the
// Teacher handed on this turn, the current exercise's reference solution and the correct
// option of the current Quiz question, if any.
export interface ResponsePackageGate {
  snapshot: TurnSnapshot
  roleTable: RoleTable
  course: CourseScope
  handed: readonly string[]
  referenceSolution: string
  quizOption: QuizOption | null
}

export interface ResponsePackageVerdict {
  decision: 'allow' | 'block'
  move: Verdict | null
  readingSuggestion: (RuleCheck & { decision: 'allow' | 'block' }) | null
  // Every check run on the package: the move's, then the reply's, then the reading suggestion's.
  ruleChecks: RuleCheck[]
}

// The VerifyShield's one entry point for the Teacher's output. The move check, the
// solution-disclosure rule and the reading-suggestion check are its steps; it is pure and
// deterministic. The disclosure rule runs whether or not the move check is switched on.
export function ruleResponsePackage(responsePackage: ResponsePackage, gate: ResponsePackageGate): ResponsePackageVerdict {
  const move = responsePackage.move
    ? decide([responsePackage.move], gate.snapshot, gate.roleTable, gate.course)[0] ?? null
    : null
  const disclosure = responsePackage.reply !== null
    ? checkSolutionDisclosure(responsePackage.reply, gate.referenceSolution, gate.quizOption)
    : null
  const suggestion = responsePackage.readingSuggestion
    ? checkReadingSuggestion(responsePackage.readingSuggestion.passageId, gate.handed)
    : null
  const ruleChecks: RuleCheck[] = [
    ...(move?.ruleChecks ?? []),
    ...(disclosure ? [disclosure] : []),
    ...(suggestion ? [{ ruleId: suggestion.ruleId, passed: suggestion.passed, reasonCode: suggestion.reasonCode }] : []),
  ]
  const blocked = move?.decision === 'block' || disclosure?.passed === false || suggestion?.decision === 'block'
  return { decision: blocked ? 'block' : 'allow', move, readingSuggestion: suggestion, ruleChecks }
}
