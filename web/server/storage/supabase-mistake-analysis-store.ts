import { createClient } from '@supabase/supabase-js'
import { mistakeAnalysisSchema } from '../../shared/mistake-analysis'
import type { CheckedChatAnalysis, MistakeAnalysisStore } from './mistake-analysis-store'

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
        ...('evidenceAt' in run ? { evidence_at: run.evidenceAt } : {}),
        started_at: run.startedAt,
        model_ms: run.modelMs,
        verification_ms: run.verificationMs,
        input_tokens: run.tokens.input,
        output_tokens: run.tokens.output,
        outcome: run.outcome,
        verdict: run.verdict,
        checked_analysis: run.analysis,
        raw_output: run.rawOutput,
      }).abortSignal(signal)
      if (result.error) throw new Error(result.error.message)
    },
    async checkedChat(studentId, courseId, signal) {
      const analyses: CheckedChatAnalysis[] = []
      const pageSize = 500
      for (let offset = 0; ; offset += pageSize) {
        const result = await supabase.from('co_learner_runs')
          .select('evidence_ref, module_id, exercise_id, evidence_at, checked_analysis, mistake_records(recorded_at)')
          .eq('student_id', studentId).eq('course_id', courseId)
          .eq('source', 'student_message').eq('outcome', 'ok')
          .order('evidence_at', { ascending: true }).order('turn_id', { ascending: true })
          .range(offset, offset + pageSize - 1)
          .abortSignal(signal)
        if (result.error) throw new Error(result.error.message)
        for (const row of result.data) {
          const parsed = mistakeAnalysisSchema.safeParse(row.checked_analysis)
          const checkedAt = row.mistake_records[0]?.recorded_at
          if (!parsed.success || !row.exercise_id || !row.evidence_at || !checkedAt
            || parsed.data.mistakes.some(item => item.evidenceRef !== row.evidence_ref)) continue
          analyses.push({
            evidenceRef: row.evidence_ref, moduleId: row.module_id, exerciseId: row.exercise_id,
            time: row.evidence_at, checkedAt, analysis: parsed.data,
          })
        }
        if (result.data.length < pageSize) return analyses
      }
    },
  }
}
