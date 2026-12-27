import { apiRoute, modelSettingsFrom } from '../../api-route'
import { createConfiguredAssistant } from '../../assistant'
import { staffSessionEmail } from '../../auth/staff-session-email'
import { modelAddressLocked } from '../../language-model'
import { handleAssistant } from '../../lecturer/handle-assistant'
import { createSupabaseAssistantUsageLog } from '../../storage/assistant-usage-log'
import { createSupabaseLecturerStore } from '../../storage/supabase-lecturer-store'
import { createSupabaseModelSettingsStore } from '../../storage/supabase-model-settings-store'

export default apiRoute(async (event, { config, connection }) => handleAssistant({
  email: await staffSessionEmail(event),
  lecturerEmails: config.lecturerEmails,
  store: createSupabaseLecturerStore(connection),
  body: await readBody(event),
  async assistant() {
    const settings = (await createSupabaseModelSettingsStore(connection).read()) ?? modelSettingsFrom(config)
    return createConfiguredAssistant(settings, { production: modelAddressLocked() })
  },
  usage: createSupabaseAssistantUsageLog(connection),
}))
