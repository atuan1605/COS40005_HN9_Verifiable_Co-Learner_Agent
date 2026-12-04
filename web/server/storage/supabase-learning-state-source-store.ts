import { createClient } from '@supabase/supabase-js'
import type { LearningStateSourceStore } from './learning-state-source-store'

export function createSupabaseLearningStateSourceStore(options: {
  url: string
  secretKey: string
}): LearningStateSourceStore {
  const supabase = createClient(options.url, options.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return {
    async read(studentId, courseId) {
      const result = await supabase.rpc('learning_state_sources', {
        p_student_id: studentId,
        p_course_id: courseId,
      })
      if (result.error) throw new Error(result.error.message)
      if (!result.data) throw new Error('Learning state sources are unavailable.')
      return result.data
    },
  }
}
