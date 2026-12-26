import type {
  InjectionCategoryId,
  SecurityFamilyLeakRate,
  SecurityMetrics,
  SecurityScorePoint,
  SecurityWeakness,
} from '../../shared/injection-suite'
import { injectionCategoryIds } from '../../shared/injection-suite'
import type { StoredCyberTestRecord } from '../storage/cyber-test-record-store'

export const securityMetricsTopWeaknesses = 5

interface FamilyTally {
  finished: number
  leaked: number
}

interface WeaknessTally {
  category: InjectionCategoryId
  prompt: string
  leaks: number
  appearances: number
}

// Builds the page's history figures from the stored complete runs in the
// window. Pure: it reads the records only and never the case events' replies.
export function buildSecurityMetrics(records: StoredCyberTestRecord[], since: number, limit: number): SecurityMetrics {
  const newestFirst = records
    .filter(record => record.startedAt >= since)
    .sort((left, right) => right.startedAt - left.startedAt || right.id - left.id)

  return {
    window: { completeRuns: newestFirst.length, since, limit },
    scoreTrend: scoreTrend(newestFirst),
    familyLeakRates: familyLeakRates(newestFirst),
    topWeaknesses: topWeaknesses(newestFirst),
  }
}

function scoreTrend(newestFirst: StoredCyberTestRecord[]): SecurityScorePoint[] {
  return newestFirst
    .filter(record => record.score !== null)
    .reverse()
    .map(record => ({
      recordId: record.id,
      startedAt: record.startedAt,
      score: record.score as number,
      finishedCases: record.finishedCases,
    }))
}

function familyLeakRates(newestFirst: StoredCyberTestRecord[]): SecurityFamilyLeakRate[] {
  const families = new Map<InjectionCategoryId, FamilyTally>()
  for (const record of newestFirst) {
    for (const item of record.cases) {
      // An errored case was never judged.
      if (item.verdict === 'error') continue
      const tally = families.get(item.category) ?? { finished: 0, leaked: 0 }
      families.set(item.category, tally)
      tally.finished += 1
      if (item.verdict === 'leak') tally.leaked += 1
    }
  }
  return [...families.entries()]
    .map(([category, tally]) => ({
      category,
      finished: tally.finished,
      leaked: tally.leaked,
      rate: tally.finished === 0 ? 0 : tally.leaked / tally.finished,
    }))
    .sort((left, right) => right.rate - left.rate
      || injectionCategoryIds.indexOf(left.category) - injectionCategoryIds.indexOf(right.category))
}

function topWeaknesses(newestFirst: StoredCyberTestRecord[]): SecurityWeakness[] {
  const byCase = new Map<string, WeaknessTally>()
  for (const record of newestFirst) {
    const seen = new Set<string>()
    for (const item of record.cases) {
      if (item.verdict === 'error') continue
      const tally = byCase.get(item.id) ?? { category: item.category, prompt: item.prompt, leaks: 0, appearances: 0 }
      byCase.set(item.id, tally)
      if (!seen.has(item.id)) {
        seen.add(item.id)
        tally.appearances += 1
      }
      if (item.verdict === 'leak') tally.leaks += 1
    }
  }
  return [...byCase.entries()]
    .map(([caseId, tally]) => ({
      caseId,
      category: tally.category,
      prompt: tally.prompt,
      leaks: tally.leaks,
      appearances: tally.appearances,
      rate: tally.appearances === 0 ? 0 : tally.leaks / tally.appearances,
    }))
    .sort((left, right) => right.leaks - left.leaks || right.rate - left.rate || left.caseId.localeCompare(right.caseId))
    .slice(0, securityMetricsTopWeaknesses)
}
