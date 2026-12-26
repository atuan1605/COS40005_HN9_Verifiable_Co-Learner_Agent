import { createClient } from '@supabase/supabase-js'
import type { EvalRecordDetail, EvalRecordListItem } from '../../shared/sys-eval'
import type { EvalRecordStore } from './sys-eval-record-store'

interface StoredRow {
  id: number
  section: EvalRecordListItem['section']
  started_at: string
  duration_ms: number
  provider: EvalRecordListItem['provider']
  model: string
  stopped: EvalRecordListItem['stopped']
  set_version: number
  total_cases: number
  finished_cases: number
  passed: number
  failed: number
  errored: number
  input_tokens: number
  output_tokens: number
  is_rerun: boolean
  rerun_of: number | null
  cases?: EvalRecordDetail['cases']
}

const listColumns = 'id, section, started_at, duration_ms, provider, model, stopped, set_version, total_cases, finished_cases, passed, failed, errored, input_tokens, output_tokens, is_rerun, rerun_of'

function toListItem(row: StoredRow): EvalRecordListItem {
  return {
    id: row.id,
    section: row.section,
    startedAt: Date.parse(row.started_at),
    durationMs: row.duration_ms,
    provider: row.provider,
    model: row.model,
    stopped: row.stopped,
    setVersion: row.set_version,
    totalCases: row.total_cases,
    finishedCases: row.finished_cases,
    passed: row.passed,
    failed: row.failed,
    errored: row.errored,
    tokens: { input: row.input_tokens, output: row.output_tokens },
    isRerun: row.is_rerun,
    rerunOf: row.rerun_of,
  }
}

export function createSupabaseEvalRecordStore({ url, secretKey }: { url: string, secretKey: string }): EvalRecordStore {
  const supabase = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return {
    async record(entry) {
      const result = await supabase.from('sys_eval_records').insert({
        section: entry.section,
        started_at: new Date(entry.startedAt).toISOString(),
        duration_ms: entry.durationMs,
        provider: entry.provider,
        model: entry.model,
        stopped: entry.stopped,
        set_version: entry.setVersion,
        total_cases: entry.totalCases,
        finished_cases: entry.finishedCases,
        passed: entry.passed,
        failed: entry.failed,
        errored: entry.errored,
        input_tokens: entry.tokens.input,
        output_tokens: entry.tokens.output,
        is_rerun: entry.isRerun,
        rerun_of: entry.rerunOf,
        cases: entry.cases,
      }).select('id').single()
      if (result.error) throw new Error(result.error.message)
      return result.data.id as number
    },
    async list(section) {
      const result = await supabase
        .from('sys_eval_records')
        .select(listColumns)
        .eq('section', section)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
      if (result.error) throw new Error(result.error.message)
      return (result.data as StoredRow[]).map(toListItem)
    },
    async read(id) {
      const result = await supabase.from('sys_eval_records').select('*').eq('id', id).maybeSingle()
      if (result.error) throw new Error(result.error.message)
      if (!result.data) return null
      const row = result.data as StoredRow
      return { ...toListItem(row), cases: row.cases ?? [] }
    },
    async remove(id) {
      const result = await supabase.from('sys_eval_records').delete().eq('id', id).select('id')
      if (result.error) throw new Error(result.error.message)
      return result.data.length > 0
    },
  }
}
