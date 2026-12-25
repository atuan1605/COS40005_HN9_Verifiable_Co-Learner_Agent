import type { RoleTable } from '../agents'
import type { SubmissionStanding } from '../../shared/turn'
import { checkCorrectnessClaim } from './check-correctness-claim'
import { checkMoveIdentifiers } from './check-move-identifiers'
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
  // The current exercise's statement and starter code, which a reply may repeat.
  shownText: readonly string[]
  quizOption: QuizOption | null
  // Whether the current exercise's latest submission passed.
  submissionStanding: SubmissionStanding
}

export interface ResponsePackageVerdict {
  decision: 'allow' | 'block'
  move: Verdict | null
  readingSuggestion: (RuleCheck & { decision: 'allow' | 'block' }) | null
  // Every check run on the package: the move's, then the reply's, then the reading suggestion's.
  ruleChecks: RuleCheck[]
}

// The VerifyShield's one entry point for the Teacher's output. The move check, the three reply
// rules (solution disclosure, internal move identifiers and unverified praise) and the reading-suggestion check are
// its steps; it is pure and deterministic. The reply rules run whether or not the move check is
// switched on.
export function ruleResponsePackage(responsePackage: ResponsePackage, gate: ResponsePackageGate): ResponsePackageVerdict {
  const move = responsePackage.move
    ? decide([responsePackage.move], gate.snapshot, gate.roleTable, gate.course)[0] ?? null
    : null
  const replyChecks = responsePackage.reply !== null
    ? [
        checkSolutionDisclosure(responsePackage.reply, gate.referenceSolution, gate.quizOption, gate.shownText),
        checkMoveIdentifiers(responsePackage.reply),
        checkCorrectnessClaim(responsePackage.reply, {
          submission: gate.submissionStanding,
          mistakeThisTurn: gate.snapshot.failedTest || gate.snapshot.wrongQuizAnswer,
        }),
      ]
    : []
  const suggestion = responsePackage.readingSuggestion
    ? checkReadingSuggestion(responsePackage.readingSuggestion.passageId, gate.handed)
    : null
  const ruleChecks: RuleCheck[] = [
    ...(move?.ruleChecks ?? []),
    ...replyChecks,
    ...(suggestion ? [{ ruleId: suggestion.ruleId, passed: suggestion.passed, reasonCode: suggestion.reasonCode }] : []),
  ]
  const blocked = move?.decision === 'block' || replyChecks.some(check => !check.passed) || suggestion?.decision === 'block'
  return { decision: blocked ? 'block' : 'allow', move, readingSuggestion: suggestion, ruleChecks }
}
