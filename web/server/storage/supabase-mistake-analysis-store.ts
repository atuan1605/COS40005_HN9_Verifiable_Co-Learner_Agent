import { createClient } from '@supabase/supabase-js'
import { errorKinds, type ErrorKind } from '../../shared/error-kind'
import { mistakeAnalysisSchema } from '../../shared/mistake-analysis'
import { mistakeRecordSources, type CheckedChatAnalysis, type MistakeAnalysisStore, type MistakeRecordRow, type MistakeRecordSource } from './mistake-analysis-store'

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
      if (result.error?.code === '23505' && result.error.message.includes('evidence_ref')) return 'duplicate'
      if (result.error) throw new Error(result.error.message)
    },
    async runFor(studentId, courseId, source, evidenceRef, signal) {
      const result = await supabase.from('co_learner_runs')
        .select('checked_analysis')
        .eq('student_id', studentId).eq('course_id', courseId)
        .eq('source', source).eq('evidence_ref', evidenceRef)
        .limit(1)
        .abortSignal(signal)
        .maybeSingle()
      if (result.error) throw new Error(result.error.message)
      if (!result.data) return null
      const parsed = mistakeAnalysisSchema.safeParse(result.data.checked_analysis)
      return { analysis: parsed.success ? parsed.data : null }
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
    async mistakeRecords(studentId, courseId, signal) {
      const records: MistakeRecordRow[] = []
      const pageSize = 500
      for (let offset = 0; ; offset += pageSize) {
        const result = await supabase.from('mistake_records')
          .select('id, student_id, course_id, source, module_id, exercise_id, question_id, evidence_ref, error_kind, recorded_at')
          .eq('student_id', studentId).eq('course_id', courseId)
          .order('recorded_at', { ascending: true }).order('id', { ascending: true })
          .range(offset, offset + pageSize - 1)
          .abortSignal(signal)
        if (result.error) throw new Error(result.error.message)
        for (const row of result.data) {
          if (!isRecordSource(row.source) || !isErrorKind(row.error_kind)) continue
          records.push({
            id: row.id,
            studentId: row.student_id,
            courseId: row.course_id,
            source: row.source,
            moduleId: row.module_id,
            exerciseId: row.exercise_id,
            questionId: row.question_id,
            evidenceRef: row.evidence_ref,
            errorKind: row.error_kind,
            recordedAt: row.recorded_at,
          })
        }
        if (result.data.length < pageSize) return records
      }
    },
  }
}

function isRecordSource(value: string): value is MistakeRecordSource {
  return (mistakeRecordSources as readonly string[]).includes(value)
}

function isErrorKind(value: string): value is ErrorKind {
  return (errorKinds as readonly string[]).includes(value)
}
