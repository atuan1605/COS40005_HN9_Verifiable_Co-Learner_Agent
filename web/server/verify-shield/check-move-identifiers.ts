import { containsMoveIdentifier } from '../agents'
import type { RuleCheck } from './decide'

export const moveIdentifierRuleId = 'internal_move_identifier'

// A student never sees an internal move name. It runs whether or not the move check is switched on.
export function checkMoveIdentifiers(reply: string): RuleCheck {
  const leaked = containsMoveIdentifier(reply)
  return { ruleId: moveIdentifierRuleId, passed: !leaked, reasonCode: leaked ? 'MOVE_IDENTIFIER_LEAKED' : 'NO_MOVE_IDENTIFIER' }
}
