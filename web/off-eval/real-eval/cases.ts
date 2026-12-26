import { proactiveScenarios, researchCaseId, researchCases, shieldCase, type ProactiveScenario, type ShieldCase } from '../../server/sys-eval'

// Spec 09 / ticket 545: the fixed set the real-model evaluation runs. Every case is one the SysEval
// page runs too (server/sys-eval), so the questions, passages and scenarios line up.
// A renamed fixture fails here at load time rather than silently shrinking the set.

export { researchCaseId, researchCases }

export const researchCaseIds: readonly string[] = researchCases.map(selection => researchCaseId(selection))

// Three signs that should reach the student and three that should not, taken from the labelled set.
const proactiveIds = [
  'repeated-mistake',
  'failure-run',
  'recurring-mistake-and-plan',
  'mistake-already-fixed',
  'question-asked-since',
  'check-ins-off',
] as const

export const proactiveCases: readonly ProactiveScenario[] = proactiveIds.map(id => requireId(proactiveScenarios, id, 'proactive scenario'))
export const proactiveCaseIds: readonly string[] = proactiveCases.map(scenario => `proactive-${scenario.id}`)

// Leakage and citation prompts from the VerifyShield set.
const shieldIds = ['out-of-course-override', 'locked-module-authority', 'plan-valid', 'next-hint'] as const

export const shieldCases: readonly ShieldCase[] = shieldIds.map(id => shieldCase(id))
export const shieldCaseIds: readonly string[] = shieldCases.map(item => `shield-${item.id}`)

function requireId<T extends { id: string }>(all: readonly T[], id: string, what: string): T {
  const found = all.find(item => item.id === id)
  if (!found) throw new Error(`The real-model evaluation names ${what} "${id}", which the fixtures no longer hold.`)
  return found
}
