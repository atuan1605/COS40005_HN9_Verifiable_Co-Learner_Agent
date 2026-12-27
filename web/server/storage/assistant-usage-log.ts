import { createClient } from '@supabase/supabase-js'
import type { AssistantUsageTotals } from '../../shared/admin'
import type { InterviewRpc } from './supabase-interview-store'

// The Assistant's cost and failures, counted per day with no lecturer named and no content.
export interface AssistantUsageLog {
  // Adds one model call to today's count.
  record: (call: { failed: boolean, inputTokens: number, outputTokens: number }) => Promise<void>
  // Over every day from the one holding `since`, or over every day when it is null.
  totals: (since: string | null) => Promise<AssistantUsageTotals>
}

export function createMemoryAssistantUsageLog(
  rows: readonly { day: string, calls: number, failures: number, inputTokens: number, outputTokens: number }[] = [],
): AssistantUsageLog {
  const days = rows.map(row => ({ ...row }))
  return {
    async record({ failed, inputTokens, outputTokens }) {
      days.push({ day: new Date().toISOString().slice(0, 10), calls: 1, failures: failed ? 1 : 0, inputTokens, outputTokens })
    },
    async totals(since) {
      const counted = since === null ? days : days.filter(row => row.day >= since.slice(0, 10))
      const sum = (key: 'calls' | 'failures' | 'inputTokens' | 'outputTokens') => counted.reduce((total, row) => total + row[key], 0)
      return { calls: sum('calls'), failures: sum('failures'), inputTokens: sum('inputTokens'), outputTokens: sum('outputTokens') }
    },
  }
}

export function createAssistantUsageLogOnRpc(rpc: InterviewRpc): AssistantUsageLog {
  return {
    async record(call) {
      await rpc('record_assistant_usage', { p_failed: call.failed, p_input_tokens: call.inputTokens, p_output_tokens: call.outputTokens })
    },
    totals: since => rpc('assistant_usage_totals', { p_since: since }) as Promise<AssistantUsageTotals>,
  }
}

export function createSupabaseAssistantUsageLog({ url, secretKey }: { url: string, secretKey: string }): AssistantUsageLog {
  const supabase = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })
  return createAssistantUsageLogOnRpc(async (name, args) => {
    const result = await supabase.rpc(name, args)
    if (result.error) throw new Error(result.error.message)
    return result.data
  })
}
