import { createRealLanguageModel, modelAddressLocked, resolveModelChoice, type ModelSettings } from '../language-model'
import type { ModelSettingsStore } from '../storage/model-settings-store'
import type { Agents } from './agents'
import { createAgents } from './create-agents'

// The model is built once per request, so an unconditional line would repeat on
// every turn. Only a change of choice is news worth printing.
let lastLogged = ''

function logOnce(line: string): void {
  if (line === lastLogged) return
  lastLogged = line
  console.info(line)
}

export function createConfiguredAgents(settings: ModelSettings, options?: { production?: boolean, studentId?: string }): Agents {
  const production = options?.production ?? false
  const choice = resolveModelChoice(settings, { production })

  // The key is never logged and never named in an error.
  logOnce(`Language model: ${choice.baseUrl}, model ${choice.model}.`)
  const connection = {
    apiKey: choice.apiKey,
    baseUrl: choice.baseUrl,
    studentId: options?.studentId,
  }
  const teacher = createRealLanguageModel({ ...connection, model: choice.model })
  if (settings.mode !== 'perAgent') return createAgents(teacher)
  const coLearner = resolveModelChoice(settings, { production, role: 'coLearner' })
  return createAgents(teacher, coLearner.model !== choice.model
    ? createRealLanguageModel({ ...connection, model: coLearner.model })
    : teacher)
}

// A saved record replaces the environment for this turn. An empty store leaves
// the environment in charge, so a server that has never been saved keeps working.
export async function agentsForTurn(
  store: ModelSettingsStore,
  env: ModelSettings,
  options?: { production?: boolean, studentId?: string },
): Promise<Agents> {
  const saved = await store.read()
  return createConfiguredAgents(saved ?? env, { production: modelAddressLocked(options?.production), studentId: options?.studentId })
}
