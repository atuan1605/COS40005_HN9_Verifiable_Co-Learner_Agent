import { modelSettingsFrom } from '../../api-route'
import { adminRoute } from '../../admin/admin-route'
import { handleConnectionTest } from '../../admin/settings'
import { createSupabaseModelSettingsStore } from '../../storage/supabase-model-settings-store'

export default adminRoute(({ caller, body, config, connection }) => handleConnectionTest({
  ...caller,
  env: modelSettingsFrom(config),
  store: createSupabaseModelSettingsStore(connection),
  body,
}))
