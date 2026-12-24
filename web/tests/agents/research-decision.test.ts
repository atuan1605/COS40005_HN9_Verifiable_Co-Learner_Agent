import { describe, expect, it } from 'vitest'
import { researchDecision } from '../../server/agents'
import type { Move } from '../../server/agents'

const moduleId = 'getting_started'

function explain(scope: string): Move {
  return { type: 'explain_concept', scope }
}

describe('researchDecision', () => {
  it.each(['explain slicing', 'define tuples', 'Why recursion?'])('researches for the short concept request %j', (text) => {
    expect(researchDecision(explain(moduleId), moduleId, text)).toBe('standard')
  })

  it.each(['What is next() used for in Python?', 'How does my progress bar loop work?'])('researches for a concept question that only contains a progress phrase: %j', (text) => {
    expect(researchDecision(explain(moduleId), moduleId, text)).toBe('standard')
  })

  it.each(['Hello!', 'thanks', 'ok', 'How am I doing?', 'what\'s next', 'Where am I?'])('answers directly for the greeting or progress question %j', (text) => {
    expect(researchDecision(explain(moduleId), moduleId, text)).toBe('direct')
  })

  it('answers directly for a non-teaching move', () => {
    expect(researchDecision({ type: 'hint_level_N', scope: moduleId, level: 1 }, moduleId, 'What is slicing?')).toBe('direct')
  })

  it('answers directly for a teaching move scoped to another module', () => {
    expect(researchDecision(explain('loops'), moduleId, 'What is slicing?')).toBe('direct')
  })
})
