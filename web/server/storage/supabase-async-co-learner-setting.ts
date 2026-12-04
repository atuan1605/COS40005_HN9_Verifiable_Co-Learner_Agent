import { createClient } from '@supabase/supabase-js'
import type { AsyncCoLearnerSetting } from './async-co-learner-setting'

export function createSupabaseAsyncCoLearnerSetting(options: {
  url: string
  secretKey: string
}): AsyncCoLearnerSetting {
  const supabase = createClient(options.url, options.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return {
    async read() {
      const result = await supabase.from('async_co_learner_settings').select('enabled').eq('id', 1).maybeSingle()
      if (result.error || !result.data) return null
      return result.data.enabled
    },
    async save(enabled) {
      const result = await supabase.from('async_co_learner_settings').upsert({ id: 1, enabled }, { onConflict: 'id' })
      if (result.error) throw new Error(result.error.message)
    },
  }
}
