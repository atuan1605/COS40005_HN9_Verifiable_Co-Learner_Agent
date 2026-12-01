import type { DecisionChain, ParityReport, SnapshotComparison } from './parity.ts'

export function formatReport(report: ParityReport, drift: SnapshotComparison): string {
  const lines = [`Parity: ${report.equal ? 'exact copy' : 'different'}`, '', 'Row counts']
  if (!report.rowCounts.length) lines.push('  none')
  for (const row of report.rowCounts) {
    lines.push(`  ${row.schema}.${row.table}  source ${showCount(row.source)}  destination ${showCount(row.destination)}`)
  }
  lines.push('', 'Storage objects')
  if (!report.storageObjects.length) lines.push('  none')
  for (const object of report.storageObjects) {
    lines.push(`  ${object.bucket}/${object.path}  source ${showStored(object.source)}  destination ${showStored(object.destination)}`)
  }
  lines.push('', 'Decision chain', `  ${chainText(report.decisionChain)}`, '', 'Differences')
  if (!report.differences.length) lines.push('  none')
  for (const difference of report.differences) lines.push(`  ${difference.kind} ${difference.name}: ${difference.detail}`)
  lines.push('', `Source write counters: ${drift.equal ? 'unchanged' : 'changed'}`)
  for (const difference of drift.differences) lines.push(`  ${difference}`)
  return `${lines.join('\n')}\n`
}

export function formatDrift(drift: SnapshotComparison): string {
  if (drift.equal) return 'Writes during the freeze: none\n'
  return `Writes during the freeze:\n${drift.differences.map(item => `  ${item}`).join('\n')}\n`
}

function showCount(value: number | null): string {
  return value == null ? 'missing' : String(value)
}

function showStored(object: { size: number, sha256: string } | null): string {
  return object ? `size ${object.size}, sha256 ${object.sha256}` : 'missing'
}

function chainText(chain: DecisionChain): string {
  if (chain.error) return chain.error
  if (chain.holds) return 'holds'
  return `first broken row ${chain.firstBrokenId}`
}
