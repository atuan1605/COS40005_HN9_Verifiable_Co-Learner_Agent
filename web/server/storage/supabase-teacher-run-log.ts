import { createClient } from '@supabase/supabase-js'
import type { TeacherRunOutcome, TeacherRunPhase } from '../../shared/teacher-run-log'
import type { DecisionVerdict } from '../../shared/turn'
import type { TeacherRunLog, TeacherRunStore } from './teacher-run-log'

export function createSupabaseTeacherRunLog({ url, secretKey }: { url: string, secretKey: string }): TeacherRunStore & TeacherRunLog {
  const supabase = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })
  return {
    async record(run) {
      const result = await supabase.from('teacher_runs').insert({
        turn_id: run.turnId,
        student_id: run.studentId,
        course_id: run.courseId,
        module_id: run.moduleId,
        phase: run.phase,
        started_at: run.startedAt,
        model_ms: run.modelMs,
        input_tokens: run.tokens.input,
        output_tokens: run.tokens.output,
        outcome: run.outcome,
        verdict: run.verdict,
      })
      if (result.error) throw new Error(result.error.message)
    },
    async latest(limit) {
      const result = await supabase.from('teacher_runs')
        .select('turn_id, course_id, phase, module_id, started_at, model_ms, input_tokens, output_tokens, outcome, verdict')
        .order('started_at', { ascending: false })
        .order('turn_id', { ascending: false })
        .limit(limit)
      if (result.error) throw new Error(result.error.message)
      return result.data.map(row => ({
        turnId: row.turn_id,
        courseId: row.course_id,
        phase: row.phase as TeacherRunPhase,
        moduleId: row.module_id,
        startedAt: row.started_at,
        modelMs: row.model_ms,
        tokens: { input: row.input_tokens, output: row.output_tokens },
        outcome: row.outcome as TeacherRunOutcome,
        verdict: row.verdict as DecisionVerdict | null,
      }))
    },
    async totals(since) {
      // Summed in the database, so the totals cover every run however many there are.
      const result = await supabase.rpc('teacher_run_totals', { p_since: since })
      if (result.error) throw new Error(result.error.message)
      const row = result.data[0]
      return {
        runs: Number(row?.runs ?? 0),
        failed: Number(row?.failed ?? 0),
        stepCap: Number(row?.step_cap ?? 0),
        inputTokens: Number(row?.input_tokens ?? 0),
        outputTokens: Number(row?.output_tokens ?? 0),
      }
    },
  }
}
