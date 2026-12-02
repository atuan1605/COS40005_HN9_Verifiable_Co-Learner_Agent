import type { RuleCheck } from '../../shared/turn'

export const readingSuggestionRuleId = 'reading_suggestion_retrieved'

// A reading suggestion may name only a passage the Co-learner retrieved and
// handed on this turn, so the Teacher can never point at an invented source.
export function checkReadingSuggestion(passageId: string, handed: readonly string[]): RuleCheck & { decision: 'allow' | 'block' } {
  const passed = handed.includes(passageId)
  return {
    ruleId: readingSuggestionRuleId,
    passed,
    reasonCode: passed ? 'PASSAGE_RETRIEVED' : 'PASSAGE_NOT_RETRIEVED',
    decision: passed ? 'allow' : 'block',
  }
}
