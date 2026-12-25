import { createClient } from '@supabase/supabase-js'
import { defaultRuleSettings, isHintStep, isSwitchableRule } from '../../shared/verify-shield-rules'
import type { VerifyShieldRuleStore } from '../verify-shield'

export function createSupabaseVerifyShieldRuleStore(options: {
  url: string
  secretKey: string
}): VerifyShieldRuleStore {
  const supabase = createClient(options.url, options.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return {
    async read() {
      const result = await supabase
        .from('verify_shield_rule_settings')
        .select('disabled_rules, hint_step')
        .eq('id', 1)
        .maybeSingle()
      if (result.error) throw new Error(result.error.message)
      if (!result.data) return defaultRuleSettings
      const { disabled_rules: disabled, hint_step: hintStep } = result.data
      return {
        // A rule that can no longer be switched off stays on, whatever was saved.
        disabledRules: Array.isArray(disabled) ? disabled.filter(isSwitchableRule) : [],
        hintStep: isHintStep(hintStep) ? hintStep : defaultRuleSettings.hintStep,
      }
    },
    async save(settings) {
      const result = await supabase.from('verify_shield_rule_settings').upsert({
        id: 1,
        disabled_rules: [...settings.disabledRules],
        hint_step: settings.hintStep,
      }, { onConflict: 'id' })
      if (result.error) throw new Error(result.error.message)
    },
  }
}
