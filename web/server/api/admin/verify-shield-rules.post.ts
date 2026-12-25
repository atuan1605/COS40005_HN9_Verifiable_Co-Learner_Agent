import { adminRoute } from '../../admin/admin-route'
import { handleVerifyShieldRules } from '../../admin/verify-shield-rules'
import { createSupabaseVerifyShieldRuleStore } from '../../storage/supabase-verify-shield-rule-store'

export default adminRoute(({ caller, body, connection }) => handleVerifyShieldRules({
  ...caller,
  rules: createSupabaseVerifyShieldRuleStore(connection),
  body,
}))
