import { createClient } from '@supabase/supabase-js'
import { activityPayload, type ActivityRecorder, type ActivityRow } from '../activity-recorder'

export function createSupabaseActivityLog(options: { url: string, secretKey: string }): ActivityRecorder {
  const supabase = createClient(options.url, options.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return {
    async record(event, signal) {
      const insert = supabase.from('activity_log').insert({
        student_id: event.studentId,
        course_id: event.courseId,
        event_type: event.type,
        payload: activityPayload(event.payload),
      })
      const result = await (signal ? insert.abortSignal(signal) : insert)
      if (result.error?.code === '23505' && (result.error.message.includes('activity_log_learning_event_unique')
        || result.error.message.includes('activity_log_editor_snapshot_unique'))) return 'replayed'
      if (result.error) throw new Error(result.error.message)
      return 'stored'
    },
    async forStudent(studentId) {
      const events: ActivityRow[] = []
      const pageSize = 500
      for (let offset = 0; ; offset += pageSize) {
        const result = await supabase.from('activity_log')
          .select('id, course_id, created_at, event_type, payload')
          .eq('student_id', studentId)
          .order('id', { ascending: true })
          .range(offset, offset + pageSize - 1)
        if (result.error) throw new Error(result.error.message)
        for (const row of result.data) {
          events.push({
            id: Number(row.id),
            courseId: row.course_id,
            time: row.created_at,
            type: row.event_type,
            moduleId: typeof row.payload.moduleId === 'string' ? row.payload.moduleId : null,
            payload: { ...row.payload },
          })
        }
        if (result.data.length < pageSize) return events
      }
    },
  }
}
