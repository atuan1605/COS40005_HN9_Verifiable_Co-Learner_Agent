import { describe, expect, it } from 'vitest'
import { runFailed, runStatusText, tokensText } from '../../app/staff/co-learner-run-text'

describe('a Co-learner run in words for staff', () => {
  it.each([
    { outcome: 'ok' as const, verdict: 'allow' as const, text: 'Checked', failed: false },
    { outcome: 'ok' as const, verdict: 'trim' as const, text: 'Checked, trimmed by the VerifyShield', failed: false },
    { outcome: 'timeout' as const, verdict: null, text: 'Timed out: the Teacher agent answered without it', failed: true },
    { outcome: 'blocked' as const, verdict: 'block' as const, text: 'Blocked by the VerifyShield: the Teacher agent answered without it', failed: true },
    { outcome: 'blocked' as const, verdict: null, text: 'Blocked as unusable: the Teacher agent answered without it', failed: true },
  ])('reads $outcome with verdict $verdict as "$text"', ({ outcome, verdict, text, failed }) => {
    expect(runStatusText({ outcome, verdict })).toBe(text)
    expect(runFailed({ outcome, verdict })).toBe(failed)
  })

  it('shows a token count the provider did not report as a dash, never zero', () => {
    expect(tokensText({ input: 1200, output: null })).toBe('1,200 in · – out')
  })
})
