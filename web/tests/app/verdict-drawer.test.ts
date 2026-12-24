import { describe, expect, it } from 'vitest'
import { agentText, codeVersionText, courseHistoryText, drawerChecks, outcomeText, reasonText, researchFindingsView, toolCallsView } from '../../app/admin/decisions'

const base = {
  outcome: 'ruled' as const,
  ruleId: 'scope_requires_unlocked_module',
  reasonCode: 'MODULE_CLOSED',
  verdict: 'downgrade' as const,
  verifyShieldOn: true,
}

describe('verdict drawer checks', () => {
  it('lists recorded checks in order with plain-English reasons and marks the last one deciding', () => {
    expect(drawerChecks({
      ...base,
      ruleChecks: [
        { ruleId: 'role_table', passed: true, reasonCode: 'ROLE_PERMITTED' },
        { ruleId: 'scope_requires_unlocked_module', passed: false, reasonCode: 'MODULE_CLOSED' },
      ],
    })).toEqual({
      note: null,
      checks: [
        { ruleId: 'role_table', passed: true, reason: 'The role table lets this agent make this move.', deciding: false },
        { ruleId: 'scope_requires_unlocked_module', passed: false, reason: 'The move is about a module the student has not unlocked yet.', deciding: true },
      ],
    })
  })

  it('says no rules were checked when the VerifyShield was off', () => {
    expect(drawerChecks({ ...base, verifyShieldOn: false, ruleChecks: [] })).toEqual({
      note: 'VerifyShield was off, no rules were checked.',
      checks: [],
    })
  })

  it('shows only the deciding rule for a record from before rule checks', () => {
    expect(drawerChecks(base)).toEqual({
      note: 'Earlier rule checks were not recorded for this decision.',
      checks: [
        { ruleId: 'scope_requires_unlocked_module', passed: false, reason: 'The move is about a module the student has not unlocked yet.', deciding: true },
      ],
    })
  })

  it('words the deciding check of an allow', () => {
    expect(drawerChecks({
      ...base,
      verdict: 'allow',
      ruleId: 'role_table',
      reasonCode: 'ROLE_PERMITTED',
      ruleChecks: [
        { ruleId: 'role_table', passed: true, reasonCode: 'ROLE_PERMITTED' },
        { ruleId: 'all_rules', passed: true, reasonCode: 'ALL_RULES_PASSED' },
      ],
    }).checks.at(-1)).toEqual({ ruleId: 'all_rules', passed: true, reason: 'Every rule passed, so the move was allowed.', deciding: true })
  })

  it('falls back to the reason code for a code it does not know', () => {
    expect(reasonText('SOMETHING_NEW')).toBe('SOMETHING_NEW')
  })
})

describe('verdict drawer research findings', () => {
  const finding = {
    id: 'passage:loops:passage:p1',
    record: 'passage:p1',
    moduleId: 'loops',
    text: 'A concept question in Loops was answered from §Lists of The Python Handbook, p. 14.',
    documentTitle: 'The Python Handbook',
    section: 'Lists',
    page: 14,
  }

  it('words the findings a plan was built beside, with where each passage sits', () => {
    expect(researchFindingsView({ research: { findings: [finding] } })).toEqual([
      {
        id: 'passage:loops:passage:p1',
        text: 'A concept question in Loops was answered from §Lists of The Python Handbook, p. 14.',
        place: '§Lists · The Python Handbook, p. 14 · module loops · record passage:p1',
      },
    ])
  })

  it('leaves out the page when the passage names none', () => {
    expect(researchFindingsView({ research: { findings: [{ ...finding, page: null }] } })?.[0]?.place)
      .toBe('§Lists · The Python Handbook · module loops · record passage:p1')
  })

  it('shows no section for a decision that carries no research, or an empty one', () => {
    expect(researchFindingsView({})).toBeNull()
    expect(researchFindingsView({ research: { findings: [] } })).toBeNull()
  })
})

describe('verdict drawer agent', () => {
  it('names the Teacher, a stored Co-learner row, and an agent since removed', () => {
    expect(agentText('teacher')).toBe('Teacher')
    expect(agentText('co_learner')).toBe('Co-learner')
    expect(agentText('deskmate')).toBe('Former assistant')
  })
})

describe('verdict drawer tool calls', () => {
  it('lists the tools the agent called, or says the trace was not recorded', () => {
    const call = { name: 'get_student_mastery', input: {}, summary: '11 modules, threshold 0.95' }
    expect(toolCallsView({ toolTrace: [call] })).toEqual({ note: null, calls: [{ name: 'get_student_mastery', input: '{}', summary: '11 modules, threshold 0.95' }] })
    expect(toolCallsView({ toolTrace: [] })).toEqual({ note: 'No tools were called.', calls: [] })
    expect(toolCallsView({})).toEqual({ note: 'Tool calls were not recorded for this decision.', calls: [] })
  })

  it('shows a step cap as its own outcome, not as a VerifyShield verdict', () => {
    const stepCap = { outcome: 'step_cap' as const, verdict: null, ruledMove: null, ruledScope: null, ruleId: null, reasonCode: null, verifyShieldOn: true }
    expect(outcomeText(stepCap)).toBe('step cap')
    expect(drawerChecks(stepCap)).toEqual({
      note: 'The Teacher reached its 3-step limit before proposing a move, so it said nothing and the VerifyShield had nothing to rule on.',
      checks: [],
    })
  })

  it('shows a failed search as its own outcome, never as a retrieval or a step cap', () => {
    const failed = { outcome: 'search_failed' as const, verdict: null, ruledMove: null, ruledScope: null, ruleId: null, reasonCode: 'SEARCH_FAILED', verifyShieldOn: true }
    expect(outcomeText(failed)).toBe('search failed — nothing handed to the Teacher')
    expect(drawerChecks(failed)).toEqual({
      note: 'The passage search failed, so nothing was handed to the Teacher and the VerifyShield had nothing to rule on. The Teacher replied from no passages.',
      checks: [],
    })
  })

  it('names the code version and course history entry, or that they were not recorded', () => {
    expect(codeVersionText('abc123')).toBe('abc123')
    expect(codeVersionText(null)).toBe('not recorded')
    expect(codeVersionText(undefined)).toBe('not recorded')
    expect(courseHistoryText(12)).toBe('12')
    expect(courseHistoryText(null)).toBe('not recorded')
    expect(courseHistoryText(undefined)).toBe('not recorded')
  })

  it('words a ruling as its verdict, with the move a downgrade gave instead', () => {
    expect(outcomeText({ outcome: 'ruled', verdict: 'allow', ruledMove: 'explain_concept', ruledScope: 'loops' })).toBe('allow')
    expect(outcomeText({ outcome: 'ruled', verdict: 'downgrade', ruledMove: 'answer_question', ruledScope: 'loops' })).toBe('downgrade → answer_question · loops')
  })
})
