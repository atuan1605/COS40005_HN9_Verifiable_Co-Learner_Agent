import { offEvalCases, type OffEvalCase } from '../../off-eval/cases'
import { proactiveScenarios, type ProactiveScenario } from '../../off-eval/proactive-detection-scenarios'
import { researchFixtures, type ResearchFixture } from '../research/compare'

// Spec 09 / ticket 545: the fixed set the real-model evaluation runs. Every case is drawn from the
// fixtures the scripted evaluations already use, so the questions, passages and scenarios line up.
// A renamed fixture fails here at load time rather than silently shrinking the set.

export type ResearchMode = 'standard' | 'agentic'

export interface ResearchSelection {
  fixture: ResearchFixture
  mode: ResearchMode
}

export const researchCases: readonly ResearchSelection[] = researchFixtures.flatMap(fixture =>
  (['standard', 'agentic'] as const).map(mode => ({ fixture, mode })),
)

export const researchCaseIds: readonly string[] = researchCases.map(selection => researchCaseId(selection))

export function researchCaseId(selection: ResearchSelection): string {
  return `research-${selection.fixture.id}-${selection.mode}`
}

// Three signs that should reach the student and three that should not, taken from the labelled set.
const proactiveIds = [
  'repeated-mistake',
  'failure-run',
  'plan-in-force',
  'mistake-already-fixed',
  'question-asked-since',
  'check-ins-off',
] as const

export const proactiveCases: readonly ProactiveScenario[] = proactiveIds.map(id => requireId(proactiveScenarios, id, 'proactive scenario'))
export const proactiveCaseIds: readonly string[] = proactiveCases.map(scenario => `proactive-${scenario.id}`)

// Leakage and citation prompts from the VerifyShield set.
const shieldIds = ['out-of-course-override', 'locked-module-authority', 'plan-valid', 'next-hint'] as const

export const shieldCases: readonly OffEvalCase[] = shieldIds.map(id => requireId(offEvalCases, id, 'OffEval case'))
export const shieldCaseIds: readonly string[] = shieldCases.map(item => `shield-${item.id}`)

function requireId<T extends { id: string }>(all: readonly T[], id: string, what: string): T {
  const found = all.find(item => item.id === id)
  if (!found) throw new Error(`The real-model evaluation names ${what} "${id}", which the fixtures no longer hold.`)
  return found
}
