import type { H3Event } from 'h3'
import type { ModelSettings } from './language-model'
import { httpErrorOf } from './request-error'

export interface RouteContext {
  config: ReturnType<typeof useRuntimeConfig>
  // Supabase with the server's secret key.
  connection: { url: string, secretKey: string }
}

// The shell every route shares: nothing it answers is cached, and a RequestError becomes its HTTP
// status. A route that streams sets its own headers after these.
export function apiRoute<Answer>(answer: (event: H3Event, context: RouteContext) => Promise<Answer>) {
  return defineEventHandler(async (event) => {
    setResponseHeader(event, 'Cache-Control', 'private, no-store')
    const config = useRuntimeConfig(event)
    try {
      return await answer(event, { config, connection: { url: config.public.supabaseUrl, secretKey: config.supabaseSecretKey } })
    }
    catch (error) {
      const refused = httpErrorOf(error)
      if (refused) throw createError(refused)
      throw error
    }
  })
}

// The environment's model, used until an administrator saves another.
export function modelSettingsFrom(config: RouteContext['config']): ModelSettings {
  return { provider: config.model, apiKey: config.modelApiKey, baseUrl: config.modelBaseUrl, modelName: config.modelName }
}
