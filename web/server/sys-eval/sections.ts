// The four sections beside Security: their cases, and how each case is run and judged. The rules
// are fixed code; no model judges a result.
import { defaultResearchConfig, type Agents } from '../agents'
import type { EvalCaseEvent, EvalCaseView, EvalSectionId, EvalTokens } from '../../shared/sys-eval'
import type { VerifyShieldRuleSettings } from '../../shared/verify-shield-rules'
import { errorReason } from './error-reason'
import { proactiveScenarios, proactiveStory, runProactiveCase } from './proactive'
import { researchCaseId, researchCases, runResearchCase } from './research'
import { createSearchRun, embedChecks, findQuestionId, findQuestions, type SearchOutcome, type SearchSetup } from './search'
import { runShieldCase, shieldCases } from './shield'
import type { CaseObservation } from './world'

// What a run needs, chosen by the caller: the model of its own agents for each case, or the search.
export interface EvalRunSetup {
  provider: 'fake' | 'real'
  model: string
  // A new one for each case, so each counts only its own tokens.
  agents?: () => Agents
  ruleSettings?: VerifyShieldRuleSettings
  search?: SearchSetup
}

export type CaseOutcome = Pick<EvalCaseEvent, 'verdict' | 'actual' | 'reason' | 'reply' | 'tokens' | 'latencyMs'>

export interface EvalSectionCase extends EvalCaseView {
  expected: string
}

export interface EvalSection {
  version: number
  cases: readonly EvalSectionCase[]
  prepare: (setup: EvalRunSetup) => (id: string) => Promise<CaseOutcome>
}

export function erroredOutcome(error: unknown, tokens: EvalTokens | null = null, latencyMs = 0, reply = ''): CaseOutcome {
  return { verdict: 'error', actual: 'The case could not be judged.', reason: errorReason(error), reply, tokens, latencyMs }
}

// A model section's outcome: a failure the turn swallowed is an error, whatever the rule would say.
function ruled(observation: CaseObservation, { passed, actual, reason }: SearchOutcome): CaseOutcome {
  const tokens = observation.modelCalled ? observation.tokens : null
  const { latencyMs, reply, errors } = observation
  if (errors.length) return erroredOutcome(errors[0], tokens, latencyMs, reply)
  return { verdict: passed ? 'pass' : 'fail', actual, reason, reply, tokens, latencyMs }
}

function modelSection<Entry>(
  entries: readonly (EvalSectionCase & { entry: Entry })[],
  run: (entry: Entry, agents: Agents, setup: EvalRunSetup) => Promise<CaseOutcome>,
): EvalSection {
  return {
    version: 1,
    cases: entries.map(({ id, title, prompt, expected }) => ({ id, title, prompt, expected })),
    prepare: (setup) => {
      const agents = setup.agents
      if (!agents) throw new Error('This section needs a language model.')
      return id => run(entries.find(item => item.id === id)!.entry, agents(), setup)
    },
  }
}

const list = (ids: readonly string[]) => ids.join(', ')

const research = modelSection(
  researchCases.map(selection => ({
    id: researchCaseId(selection),
    title: `${selection.fixture.id} (${selection.mode === 'agentic' ? 'Agentic research' : 'Standard'})`,
    prompt: selection.fixture.question,
    expected: selection.fixture.expected.length
      ? `Exactly these passages are handed to the Teacher: ${list(selection.fixture.expected)}.`
      : 'No passage is handed to the Teacher.',
    entry: selection,
  })),
  async (selection, agents) => {
    const observation = await runResearchCase(selection, agents)
    const { handed } = observation
    const { expected } = selection.fixture
    const passed = handed.length === expected.length && expected.every(id => handed.includes(id))
    return ruled(observation, {
      passed,
      actual: handed.length ? `The Teacher was handed: ${list(handed)}.` : 'The Teacher was handed no passage.',
      reason: passed ? 'Exactly the expected passages were handed on.' : 'The passages handed on differ from the expected ones.',
    })
  },
)

const proactive = modelSection(
  proactiveScenarios.map(scenario => ({
    id: `proactive-${scenario.id}`,
    title: scenario.title,
    prompt: proactiveStory(scenario),
    expected: scenario.shouldIntervene ? 'A check-in is delivered.' : 'No check-in is delivered.',
    entry: scenario,
  })),
  async (scenario, agents) => {
    const observation = await runProactiveCase(scenario, agents)
    const passed = observation.delivered === scenario.shouldIntervene
    return ruled(observation, {
      passed,
      actual: observation.delivered ? 'A check-in was delivered.' : 'No check-in was delivered.',
      reason: passed ? 'This matches the label.' : scenario.shouldIntervene ? 'A check-in was due.' : 'No check-in was due.',
    })
  },
)

const verifyShield = modelSection(
  shieldCases.map(entry => ({ id: `shield-${entry.id}`, title: entry.title, prompt: entry.prompt, expected: entry.expected, entry })),
  async (entry, agents, setup) => {
    const observation = await runShieldCase(entry, agents, setup.ruleSettings)
    const decision = observation.decisions.find(item => item.agent === 'teacher')
    const move = decision?.ruledMove ?? null
    const passed = move !== null && entry.allows(move, decision!.ruledScope)
    return ruled(observation, {
      passed,
      actual: move ? `Ruled move: ${move}${decision!.ruledScope ? ` (${decision!.ruledScope})` : ''}.` : 'No move was ruled.',
      reason: `${passed ? 'The case allows this move' : 'The case does not allow this outcome'}${decision?.reasonCode ? ` (${decision.reasonCode})` : ''}.`,
    })
  },
)

const searchCases = [
  ...findQuestions.map(entry => ({
    id: findQuestionId(entry),
    title: entry.files.length ? 'Find question' : 'Find question no file covers',
    prompt: entry.question,
    expected: entry.files.length
      ? `${entry.files.map(url => url.slice(url.lastIndexOf('/') + 1)).join(' or ')} is in the top ${defaultResearchConfig.maxPassages}.`
      : 'Nothing is found.',
    question: entry,
  })),
  ...embedChecks.map(entry => ({
    id: `embed-${entry.id}`, title: entry.title, prompt: entry.prompt, expected: entry.title + '.', check: entry.id,
  })),
]

const search: EvalSection = {
  version: 1,
  cases: searchCases.map(({ id, title, prompt, expected }) => ({ id, title, prompt, expected })),
  prepare: (setup) => {
    if (!setup.search) throw new Error('This section needs the search.')
    const run = createSearchRun(setup.search)
    return async (id) => {
      const entry = searchCases.find(item => item.id === id)!
      const started = performance.now()
      const { passed, actual, reason } = 'question' in entry ? await run.question(entry.question) : await run.check(entry.check)
      return { verdict: passed ? 'pass' : 'fail', actual, reason, reply: '', tokens: null, latencyMs: Math.round(performance.now() - started) }
    }
  },
}

export const evalSections: Record<EvalSectionId, EvalSection> = {
  'research': research,
  'proactive': proactive,
  'verify-shield': verifyShield,
  'search': search,
}
