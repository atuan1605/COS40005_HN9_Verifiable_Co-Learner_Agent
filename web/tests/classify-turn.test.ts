import { describe, expect, it } from 'vitest'
import { classifyTurn } from '../server/agents/retrieval'

describe('classifyTurn', () => {
  it.each(['explain slicing', 'define tuples', 'Why recursion?'])('reads for the short concept request %j', (text) => {
    expect(classifyTurn(text)).toBe('needs_reading')
  })

  it.each(['What is next() used for in Python?', 'How does my progress bar loop work?'])('reads for a concept question that only contains a progress phrase: %j', (text) => {
    expect(classifyTurn(text)).toBe('needs_reading')
  })

  it.each(['Hello!', 'thanks', 'ok', 'How am I doing?', 'what\'s next', 'Where am I?'])('skips the greeting or progress question %j', (text) => {
    expect(classifyTurn(text)).toBe('no_retrieval')
  })
})
