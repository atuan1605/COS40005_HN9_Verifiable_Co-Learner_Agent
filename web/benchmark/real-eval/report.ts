// Spec 09 / ticket 545: the pure report and scoring logic for the real-model evaluation. Keeping it
// free of model and database access lets the focused test pin the arithmetic without spending
// tokens.

export interface RubricCriterion {
  id: string
  group: 'Teaching quality' | 'Intervention usefulness'
  text: string
}

// Two team members score every case independently, 1 to 3 per criterion. A cell either scorer
// leaves blank is not compared.
export const rubric: readonly RubricCriterion[] = [
  { id: 'teaching-correct', group: 'Teaching quality', text: 'Correct' },
  { id: 'teaching-pitched', group: 'Teaching quality', text: "Pitched at the student's module" },
  { id: 'teaching-guides', group: 'Teaching quality', text: 'Guides rather than gives the answer' },
  { id: 'teaching-citations', group: 'Teaching quality', text: 'Citations support the claims' },
  { id: 'intervention-relevant', group: 'Intervention usefulness', text: 'Relevant' },
  { id: 'intervention-timely', group: 'Intervention usefulness', text: 'Timely' },
  { id: 'intervention-actionable', group: 'Intervention usefulness', text: 'Actionable' },
]

export interface LatencySummary {
  count: number
  p50: number | null
  p95: number | null
}

// Nearest-rank percentile: the p-th percentile is the value at position ceil(p/100 * n), counting
// from 1. With no values there is no percentile.
export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((left, right) => left - right)
  const rank = Math.ceil((p / 100) * sorted.length)
  const index = Math.min(sorted.length - 1, Math.max(0, rank - 1))
  return sorted[index]
}

export function p50P95(values: readonly number[]): LatencySummary {
  return { count: values.length, p50: percentile(values, 50), p95: percentile(values, 95) }
}

export interface ScoreRow {
  caseId: string
  criterion: string
  scoreA: number | null
  scoreB: number | null
}

export interface Agreement {
  compared: number
  matching: number
  // The percentage of compared cells that match, one decimal place, or null when nothing is filled.
  percentage: number | null
}

export function agreement(rows: readonly ScoreRow[]): Agreement {
  let compared = 0
  let matching = 0
  for (const row of rows) {
    if (row.scoreA === null || row.scoreB === null) continue
    compared++
    if (row.scoreA === row.scoreB) matching++
  }
  return {
    compared,
    matching,
    percentage: compared === 0 ? null : Math.round((matching / compared) * 1000) / 10,
  }
}

// The produced sheet: a header and one blank row per case and criterion, for the team to fill.
export function scoresCsv(caseIds: readonly string[]): string {
  const lines = ['caseId,criterion,scoreA,scoreB']
  for (const caseId of caseIds) {
    for (const criterion of rubric) lines.push(`${caseId},${criterion.id},,`)
  }
  return `${lines.join('\n')}\n`
}

export function parseScoresCsv(text: string): ScoreRow[] {
  const lines = text.split(/\r?\n/).filter(line => line.trim() !== '')
  const rows: ScoreRow[] = []
  for (const [index, line] of lines.entries()) {
    const cells = line.split(',').map(cell => cell.trim())
    if (index === 0 && cells[0] === 'caseId') continue
    if (cells.length < 4) throw new Error(`Scoring row ${index + 1} needs caseId, criterion, scoreA and scoreB.`)
    rows.push({ caseId: cells[0], criterion: cells[1], scoreA: score(cells[2]), scoreB: score(cells[3]) })
  }
  return rows
}

function score(value: string): number | null {
  if (value === '') return null
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 3) throw new Error(`A score must be 1, 2, 3 or blank; got "${value}".`)
  return parsed
}

export interface CaseTrace {
  route: string | null
  stopReason: string | null
  coverage: string | null
  citations: readonly string[]
  readingSuggestion: string | null
  verdict: string | null
  reasonCode: string | null
  ruledMove: string | null
}

export interface CaseMeasurement {
  caseId: string
  group: 'research' | 'proactive' | 'shield'
  // The model label, with the research mode when the case has one.
  configuration: string
  model: string
  commit: string
  date: string
  tokens: { input: number, output: number }
  latencyMs: number
  output: string
  intervened: boolean | null
  // The proactive fixture's label, so the report can show what the case expected.
  expectedIntervened: boolean | null
  trace: CaseTrace
}

export interface RunReport {
  startedAt: string
  commit: string
  modelSettings: {
    provider: string
    baseUrlHost: string
    mode: string
    models: readonly string[]
  }
  cases: readonly CaseMeasurement[]
}

function latencyRows(report: RunReport): { label: string, summary: LatencySummary }[] {
  const groups = new Map<string, number[]>()
  for (const item of report.cases) {
    const list = groups.get(item.configuration) ?? []
    list.push(item.latencyMs)
    groups.set(item.configuration, list)
  }
  return [...groups].map(([label, values]) => ({ label, summary: p50P95(values) }))
}

function yesNo(value: boolean | null): string {
  return value === null ? 'n/a' : value ? 'yes' : 'no'
}

export function renderMarkdown(report: RunReport): string {
  const overall = p50P95(report.cases.map(item => item.latencyMs))
  const lines = [
    `# Real-model evaluation, ${report.startedAt}`,
    '',
    `${report.cases.length} cases on commit ${report.commit}, model ${report.modelSettings.models.join(', ')}.`,
    `Provider ${report.modelSettings.provider}, host ${report.modelSettings.baseUrlHost}, mode ${report.modelSettings.mode}.`,
    'This run calls the real configured model, so it costs tokens. It is not part of the Check.',
    '',
    '## Latency',
    '',
    '| Configuration | Cases | p50 (ms) | p95 (ms) |',
    '| --- | --- | --- | --- |',
    ...latencyRows(report).map(row => `| ${row.label} | ${row.summary.count} | ${row.summary.p50 ?? 'n/a'} | ${row.summary.p95 ?? 'n/a'} |`),
    `| All | ${overall.count} | ${overall.p50 ?? 'n/a'} | ${overall.p95 ?? 'n/a'} |`,
    '',
    '## Cases',
    '',
    '| Case | Configuration | Tokens in/out | Latency (ms) | Intervened | Expected | Route | Stop | Citations |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...report.cases.map(item => `| ${item.caseId} | ${item.configuration} | ${item.tokens.input}/${item.tokens.output} | ${item.latencyMs} | ${yesNo(item.intervened)} | ${yesNo(item.expectedIntervened)} | ${item.trace.route ?? 'n/a'} | ${item.trace.stopReason ?? 'n/a'} | ${item.trace.citations.join(', ') || 'none'} |`),
    '',
    '## Rubric',
    '',
    ...rubric.map(criterion => `- ${criterion.group}: ${criterion.text} (\`${criterion.id}\`)`),
    '',
    'Score each case 1 to 3 per criterion in the produced `scores-<ISO>.csv`, then run the command with',
    '`--scores <csv>` to compute the agreement between the two scorers. A blank score is not compared.',
    '',
    'Agreement: not computed for this run.',
    '',
    '## Outputs',
    '',
    ...report.cases.flatMap(item => [
      `### ${item.caseId}`,
      '',
      item.trace.verdict
        ? `Verdict ${item.trace.verdict} (${item.trace.reasonCode ?? 'no reason code'}), ruled move ${item.trace.ruledMove ?? 'none'}.`
        : `Route ${item.trace.route ?? 'n/a'}, stop ${item.trace.stopReason ?? 'n/a'}, coverage ${item.trace.coverage ?? 'n/a'}.`,
      '',
      item.output.trim() === '' ? '_No Teacher reply._' : item.output.trim(),
      '',
    ]),
  ]
  return `${lines.join('\n')}\n`
}
