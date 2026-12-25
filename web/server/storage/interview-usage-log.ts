import { createClient } from '@supabase/supabase-js'
import type { InterviewUsageTotals } from '../../shared/admin'
import type { InterviewRpc } from './supabase-interview-store'

// The Interviewer's cost as the administrator's Agents page reads it, across every course. No
// student is read.
export interface InterviewUsageLog {
  // Over every Interview that started at or after `since`, or over every one when it is null.
  totals: (since: string | null) => Promise<InterviewUsageTotals>
}

export function createMemoryInterviewUsageLog(
  rows: readonly { startedAt: string, inputTokens: number, outputTokens: number }[] = [],
): InterviewUsageLog {
  return {
    async totals(since) {
      const counted = since === null ? rows : rows.filter(row => Date.parse(row.startedAt) >= Date.parse(since))
      return {
        interviews: counted.length,
        inputTokens: counted.reduce((sum, row) => sum + row.inputTokens, 0),
        outputTokens: counted.reduce((sum, row) => sum + row.outputTokens, 0),
      }
    },
  }
}

export function createInterviewUsageLogOnRpc(rpc: InterviewRpc): InterviewUsageLog {
  return {
    totals: since => rpc('interviewer_usage_totals', { p_since: since }) as Promise<InterviewUsageTotals>,
  }
}

export function createSupabaseInterviewUsageLog({ url, secretKey }: { url: string, secretKey: string }): InterviewUsageLog {
  const supabase = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })
  return createInterviewUsageLogOnRpc(async (name, args) => {
    const result = await supabase.rpc(name, args)
    if (result.error) throw new Error(result.error.message)
    return result.data
  })
}
