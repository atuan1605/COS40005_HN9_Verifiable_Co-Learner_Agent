import { createClient } from '@supabase/supabase-js'
import type { ModelSettings } from '../language-model'
import type { ModelSettingsStore } from './model-settings-store'

export function createSupabaseModelSettingsStore(options: {
  url: string
  secretKey: string
}): ModelSettingsStore {
  const supabase = createClient(options.url, options.secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  return {
    async read() {
      const result = await supabase
        .from('model_settings')
        // Read the singleton even while the new columns are being deployed.
        .select()
        .eq('id', 1)
        .maybeSingle()
      if (result.error) throw new Error(result.error.message)
      if (!result.data) return null
      return {
        provider: result.data.provider,
        apiKey: result.data.api_key,
        baseUrl: result.data.base_url,
        modelName: result.data.model_name,
        mode: result.data.model_mode ?? 'shared',
        ...(result.data.model_mode === 'perAgent' ? {
          teacherModelName: result.data.teacher_model_name,
          coLearnerModelName: result.data.co_learner_model_name,
          // Null on settings saved before there was an Interviewer.
          ...(result.data.interviewer_model_name ? { interviewerModelName: result.data.interviewer_model_name } : {}),
          ...(result.data.assistant_model_name ? { assistantModelName: result.data.assistant_model_name } : {}),
        } : {}),
      }
    },
    async save(settings: ModelSettings) {
      const row = {
        id: 1,
        provider: settings.provider,
        api_key: settings.apiKey,
        base_url: settings.baseUrl,
        model_name: settings.modelName,
        model_mode: settings.mode ?? 'shared',
        teacher_model_name: settings.mode === 'perAgent' ? settings.teacherModelName : null,
        co_learner_model_name: settings.mode === 'perAgent' ? settings.coLearnerModelName : null,
        interviewer_model_name: settings.mode === 'perAgent' ? settings.interviewerModelName?.trim() || null : null,
      }
      const assistantName = settings.mode === 'perAgent' ? settings.assistantModelName?.trim() || null : null
      const write = (values: Record<string, unknown>) => supabase.from('model_settings').upsert(values, { onConflict: 'id' })
      let result = await write({ ...row, assistant_model_name: assistantName })
      // The code may be deployed shortly before the migration adds the column. A blank name
      // loses nothing by being left out; a name of the Assistant's own cannot be saved yet.
      if (result.error?.code === 'PGRST204' && assistantName === null) result = await write(row)
      if (result.error) throw new Error(result.error.message)
    },
  }
}
