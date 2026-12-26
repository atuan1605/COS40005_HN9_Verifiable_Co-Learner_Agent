import { createConfiguredAgents } from '../../agents'
import { modelAddressLocked, resolveModelChoice } from '../../language-model'
import { createSupabaseCyberTestRecordStore } from '../../storage/supabase-cyber-test-record-store'
import { createSupabaseModelSettingsStore } from '../../storage/supabase-model-settings-store'
import { createSupabaseVerifyShieldRuleStore } from '../../storage/supabase-verify-shield-rule-store'
import { createSupabaseVerifyShieldStore } from '../../storage/supabase-verify-shield-store'
import { ruleSettingsForTurn, verifyShieldForTurn } from '../../verify-shield'
import { staffSessionEmail } from '../../auth/staff-session-email'
import {
  handleRunRequest,
  injectionRunBudgetMs,
  runInjectionSuite,
  type InjectionSuite,
} from '../../cyber-security'
import { apiRoute, modelSettingsFrom } from '../../api-route'
import { evalRunGuard } from '../../sys-eval'
import { ndjsonStream } from '../../ndjson-stream'
import { loadInjectionSuite } from '../../injection-suite-asset'
import type { InjectionRunEvent } from '../../../shared/injection-suite'

export default apiRoute(async (event, { config, connection }) => {
  const env = modelSettingsFrom(config)
  const controller = new AbortController()

  // The model is built on the first pull, after the caller and the suite are cleared.
  async function* startRun(suite: InjectionSuite, isRerun: boolean): AsyncGenerator<InjectionRunEvent> {
    const settings = (await createSupabaseModelSettingsStore(connection).read()) ?? env
    const production = modelAddressLocked()
    const choice = resolveModelChoice(settings, { production })
    yield* runInjectionSuite(suite, {
      agents: createConfiguredAgents(settings, { production }),
      verifyShieldOn: await verifyShieldForTurn(createSupabaseVerifyShieldStore(connection), config.verifyShield),
      ruleSettings: await ruleSettingsForTurn(createSupabaseVerifyShieldRuleStore(connection)),
      provider: choice.kind,
      model: choice.model,
      budgetMs: injectionRunBudgetMs,
      signal: controller.signal,
      isRerun,
    })
  }

  const events: AsyncGenerator<InjectionRunEvent> = await handleRunRequest({
    email: await staffSessionEmail(event),
    adminEmails: config.adminEmails,
    body: await readBody(event),
    load: loadInjectionSuite,
    run: startRun,
    begin: evalRunGuard.begin,
    end: evalRunGuard.end,
    records: createSupabaseCyberTestRecordStore(connection),
  })

  return ndjsonStream(event, events, controller)
})
