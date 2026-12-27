import { createRealLanguageModel, resolveModelChoice, type ModelSettings } from '../language-model'
import { createAssistant, type Assistant } from './assistant'

// The Assistant on the administrator's settings: its own model in perAgent mode, the shared
// model otherwise.
export function createConfiguredAssistant(settings: ModelSettings, options: { production?: boolean } = {}): Assistant {
  const choice = resolveModelChoice(settings, { production: options.production ?? false, role: 'assistant' })
  return createAssistant(createRealLanguageModel({ apiKey: choice.apiKey, baseUrl: choice.baseUrl, model: choice.model }))
}
