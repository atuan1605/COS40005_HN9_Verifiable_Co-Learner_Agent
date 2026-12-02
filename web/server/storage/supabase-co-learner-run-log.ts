import { createClient } from '@supabase/supabase-js'
import type { CoLearnerRunLog } from './co-learner-run-log'

export function createSupabaseCoLearnerRunLog({ url, secretKey }: { url: string, secretKey: string }): CoLearnerRunLog {
  const supabase = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })
  return {
    async latest(limit) {
      const result = await supabase.from('co_learner_runs')
        .select('turn_id, course_id, source, module_id, started_at, model_ms, verification_ms, input_tokens, output_tokens, outcome, verdict, raw_output')
        .order('started_at', { ascending: false })
        .order('turn_id', { ascending: false })
        .limit(limit)
      if (result.error) throw new Error(result.error.message)
      return result.data.map(row => ({
        turnId: row.turn_id,
        courseId: row.course_id,
        source: row.source,
        moduleId: row.module_id,
        startedAt: row.started_at,
        modelMs: row.model_ms,
        verificationMs: row.verification_ms,
        tokens: { input: row.input_tokens, output: row.output_tokens },
        outcome: row.outcome,
        verdict: row.verdict,
        rawOutput: row.raw_output,
      }))
    },
    async totals(since) {
      // Summed in the database, so the totals cover every run however many there are.
      const result = await supabase.rpc('co_learner_run_totals', { p_since: since })
      if (result.error) throw new Error(result.error.message)
      const row = result.data[0]
      return {
        runs: Number(row?.runs ?? 0),
        timeout: Number(row?.timeout ?? 0),
        blocked: Number(row?.blocked ?? 0),
        inputTokens: Number(row?.input_tokens ?? 0),
        outputTokens: Number(row?.output_tokens ?? 0),
      }
    },
  }
}
