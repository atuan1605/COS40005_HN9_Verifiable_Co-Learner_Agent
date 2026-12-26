import { createConfiguredAgents } from '../../agents'
import { modelAddressLocked, resolveModelChoice } from '../../language-model'
import { createSupabaseModelSettingsStore } from '../../storage/supabase-model-settings-store'
import { createSupabaseEvalRecordStore } from '../../storage/supabase-sys-eval-record-store'
import { createSupabaseVerifyShieldRuleStore } from '../../storage/supabase-verify-shield-rule-store'
import { ruleSettingsForTurn } from '../../verify-shield'
import { staffSessionEmail } from '../../auth/staff-session-email'
import { apiRoute, modelSettingsFrom } from '../../api-route'
import { ndjsonStream } from '../../ndjson-stream'
import { embeddingModelName, evalRunGuard, handleEvalRunRequest, readFindDocuments } from '../../sys-eval'

export default apiRoute(async (event, { config, connection }) => {
  const controller = new AbortController()
  const events = await handleEvalRunRequest({
    email: await staffSessionEmail(event),
    adminEmails: config.adminEmails,
    body: await readBody(event),
    records: createSupabaseEvalRecordStore(connection),
    guard: evalRunGuard,
    signal: controller.signal,
    async setup(section) {
      // Search uses the deployed embedding model and no language model.
      if (section === 'search') {
        return {
          provider: 'real',
          model: embeddingModelName,
          search: {
            ...connection,
            documents: () => readFindDocuments(name => useStorage('assets:extra-materials').getItemRaw<Uint8Array>(name)),
          },
        }
      }
      const settings = (await createSupabaseModelSettingsStore(connection).read()) ?? modelSettingsFrom(config)
      const production = modelAddressLocked()
      const choice = resolveModelChoice(settings, { production })
      return {
        provider: choice.kind,
        model: choice.model,
        agents: () => createConfiguredAgents(settings, { production }),
        ruleSettings: await ruleSettingsForTurn(createSupabaseVerifyShieldRuleStore(connection)),
      }
    },
  })
  return ndjsonStream(event, events, controller)
})
