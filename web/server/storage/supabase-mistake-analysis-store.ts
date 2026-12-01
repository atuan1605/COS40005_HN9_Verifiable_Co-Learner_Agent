import { createClient } from '@supabase/supabase-js'
import type { MistakeAnalysisStore } from './mistake-analysis-store'

export function createSupabaseMistakeAnalysisStore({ url, secretKey }: { url: string, secretKey: string }): MistakeAnalysisStore {
  const supabase = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })
  return {
    async record(run, signal) {
      const result = await supabase.from('co_learner_runs').insert({
        turn_id: run.turnId,
        student_id: run.studentId,
        course_id: run.courseId,
        module_id: run.moduleId,
        exercise_id: run.exerciseId,
        ...(run.questionId ? { question_id: run.questionId } : {}),
        source: run.source,
        evidence_ref: run.evidenceRef,
        started_at: run.startedAt,
        model_ms: run.modelMs,
        verification_ms: run.verificationMs,
        input_tokens: run.tokens.input,
        output_tokens: run.tokens.output,
        outcome: run.outcome,
        verdict: run.verdict,
        checked_analysis: run.analysis,
      }).abortSignal(signal)
      if (result.error) throw new Error(result.error.message)
    },
  }
}
