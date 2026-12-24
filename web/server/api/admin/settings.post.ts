import { modelSettingsFrom } from '../../api-route'
import { adminRoute } from '../../admin/admin-route'
import { handleSettings } from '../../admin/settings'
import { createSupabaseAsyncCoLearnerSetting } from '../../storage/supabase-async-co-learner-setting'
import { createSupabaseModelSettingsStore } from '../../storage/supabase-model-settings-store'
import { createSupabaseVerifyShieldStore } from '../../storage/supabase-verify-shield-store'

export default adminRoute(({ caller, body, config, connection }) => handleSettings({
  ...caller,
  env: modelSettingsFrom(config),
  store: createSupabaseModelSettingsStore(connection),
  verifyShield: createSupabaseVerifyShieldStore(connection),
  verifyShieldEnv: config.verifyShield,
  asyncCoLearner: createSupabaseAsyncCoLearnerSetting(connection),
  body,
}))
