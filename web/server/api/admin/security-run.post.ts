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
import { loadInjectionSuite } from '../../injection-suite-asset'
import type { InjectionRunEvent } from '../../../shared/injection-suite'

// One run streams at a time on this server instance. The page also disables
// Run while its stream is open; this refuses a second tab or client.
let activeRun = false

export default apiRoute(async (event, { config, connection }) => {
  const env = modelSettingsFrom(config)
  const controller = new AbortController()

  // The model is built on the first pull, after the caller and the suite are cleared.
  async function* startRun(suite: InjectionSuite): AsyncGenerator<InjectionRunEvent> {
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
    })
  }

  const events: AsyncGenerator<InjectionRunEvent> = await handleRunRequest({
    email: await staffSessionEmail(event),
    adminEmails: config.adminEmails,
    load: loadInjectionSuite,
    run: startRun,
    begin: () => {
      if (activeRun) return false
      activeRun = true
      return true
    },
    end: () => {
      activeRun = false
    },
    records: createSupabaseCyberTestRecordStore(connection),
  })

  setResponseHeader(event, 'content-type', 'application/x-ndjson; charset=utf-8')
  setResponseHeader(event, 'cache-control', 'no-cache, no-transform')
  setResponseHeader(event, 'x-accel-buffering', 'no')
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async pull(streamController) {
      try {
        const next = await events.next()
        if (next.done) {
          streamController.close()
          return
        }
        streamController.enqueue(encoder.encode(`${JSON.stringify(next.value)}\n`))
      }
      catch (error) {
        streamController.error(error)
      }
    },
    // A cancelled run stops scheduling; the generator's finally releases the guard.
    cancel() {
      controller.abort()
      void events.return(undefined)
    },
  })
  return sendStream(event, stream)
})
