import type { AdminVerifyShieldRules } from '../../shared/admin'
import { defaultRuleSettings, isHintStep, isSwitchableRule, switchableRuleIds } from '../../shared/verify-shield-rules'
import type { VerifyShieldRuleStore } from '../verify-shield'
import { AdminRequestError, requestFields, requireProductOwner, type AdministratorCaller } from './administrator'

export interface VerifyShieldRulesRequest extends AdministratorCaller {
  rules: VerifyShieldRuleStore
  body: unknown
}

// The adjustable rules of the move check, which hold for every student from their next turn.
// Answers with them as they now stand, whether or not the request changed one.
export async function handleVerifyShieldRules(request: VerifyShieldRulesRequest): Promise<AdminVerifyShieldRules> {
  requireProductOwner(request)
  const { event, ruleId, enabled, hintStep } = requestFields(request.body)
  if (event === 'rule') {
    if (!isSwitchableRule(ruleId)) throw new AdminRequestError('This rule cannot be switched.')
    if (typeof enabled !== 'boolean') throw new AdminRequestError('The rule switch is missing.')
    const current = await request.rules.read()
    await request.rules.save({
      ...current,
      disabledRules: switchableRuleIds.filter(id => id === ruleId ? !enabled : current.disabledRules.includes(id)),
    })
  }
  if (event === 'hintStep') {
    if (!isHintStep(hintStep)) throw new AdminRequestError('A hint may climb one or two rungs at a time.')
    await request.rules.save({ ...await request.rules.read(), hintStep })
  }
  if (event === 'reset') await request.rules.save(defaultRuleSettings)
  return await request.rules.read()
}
