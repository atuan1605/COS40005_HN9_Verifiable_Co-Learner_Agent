// Spec 09 / ticket 545: the real-model evaluation. Run from web/ with `pnpm off-eval:real`. It
// drives the real configured Teacher once per case over a fixed set drawn from the existing
// fixtures, and writes a metrics report plus a two-scorer rubric sheet. It is not part of
// `pnpm off-eval` or the Check: it calls the paid model. See off-eval/README.md.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createConfiguredAgents } from '../../server/agents/configured-agents'
import type { Agents } from '../../server/agents'
import { modelAddressLocked, type ModelSettings } from '../../server/language-model'
import { createSupabaseModelSettingsStore } from '../../server/storage/supabase-model-settings-store'
import type { DecisionRecord } from '../../server/storage/decision-log'
import type { StoredMessage } from '../../server/storage/conversation-store'
import {
  evalStudentId,
  runProactiveCase,
  runResearchCase,
  runShieldCase,
  type CaseObservation,
  type ProactiveScenario,
  type ShieldCase,
} from '../../server/sys-eval'
import { proactiveCases, researchCaseId, researchCases, shieldCases } from './cases'
import type { ResearchSelection } from '../../server/sys-eval'
import { agreement, parseScoresCsv, p50P95, renderMarkdown, scoresCsv, type CaseMeasurement, type CaseTrace, type RunReport } from './report'

if (existsSync('.env')) process.loadEnvFile('.env')

const outDir = 'off-eval/real-eval/results'

async function main() {
  const args = process.argv.slice(2)
  const scoresPath = flagValue(args, '--scores')
  if (args.includes('--dry-run')) {
    printPlan()
    return
  }
  // Scoring a filled sheet reads no settings and calls no model, so it never costs a second run.
  if (scoresPath) {
    const result = agreement(parseScoresCsv(readFileSync(scoresPath, 'utf8')))
    const line = result.percentage === null
      ? 'No scored cells yet.'
      : `${result.percentage}% agreement (${result.matching}/${result.compared} compared cells match).`
    mkdirSync(outDir, { recursive: true })
    writeFileSync(`${outDir}/agreement-${stamp()}.md`, `# Scorer agreement\n\n${line}\n`)
    console.log(line)
    return
  }

  const saved = await createSupabaseModelSettingsStore({
    url: required('NUXT_PUBLIC_SUPABASE_URL'),
    secretKey: required('NUXT_SUPABASE_SECRET_KEY'),
  }).read()
  if (!saved) throw new Error('There is no saved model settings row; save one in the admin settings page first.')

  const configurations = configurationsFor(saved)
  const startedAt = new Date().toISOString()
  const commit = commitHash()
  const cases: CaseMeasurement[] = []
  for (const configuration of configurations) {
    const agents = createConfiguredAgents(configuration.settings, { production: modelAddressLocked(), studentId: evalStudentId })
    for (const selection of researchCases) cases.push(await researchCase(selection, agents, configuration.label, commit))
    for (const scenario of proactiveCases) cases.push(await proactiveCase(scenario, agents, configuration.label, commit))
    for (const fixture of shieldCases) cases.push(await shieldCase(fixture, agents, configuration.label, commit))
  }

  const report: RunReport = {
    startedAt,
    commit,
    modelSettings: {
      provider: saved.provider,
      baseUrlHost: hostOf(saved.baseUrl),
      mode: saved.mode ?? 'shared',
      models: configurations.map(configuration => configuration.label),
    },
    cases,
  }
  const id = stamp()
  mkdirSync(outDir, { recursive: true })
  writeFileSync(`${outDir}/run-${id}.json`, `${JSON.stringify(report, null, 2)}\n`)
  writeFileSync(`${outDir}/run-${id}.md`, renderMarkdown(report))
  writeFileSync(`${outDir}/scores-${id}.csv`, scoresCsv(cases.map(item => item.caseId)))
  console.log(summary(report))
}

function printPlan(): void {
  console.log(`Real-model evaluation: ${researchCases.length + proactiveCases.length + shieldCases.length} cases per configuration.`)
  for (const selection of researchCases) console.log(`  ${researchCaseId(selection)} (research, ${selection.mode})`)
  for (const scenario of proactiveCases) console.log(`  proactive-${scenario.id} (proactive)`)
  for (const item of shieldCases) console.log(`  shield-${item.id} (shield)`)
  console.log('Configurations: the saved model settings row, or one per name in REAL_EVAL_MODELS.')
  console.log('Dry run: no model is called.')
}

function summary(report: RunReport): string {
  const latency = p50P95(report.cases.map(item => item.latencyMs))
  const tokens = report.cases.reduce(
    (total, item) => ({ input: total.input + item.tokens.input, output: total.output + item.tokens.output }),
    { input: 0, output: 0 },
  )
  return `${report.cases.length} cases in ${report.modelSettings.models.join(', ')}: p50 ${latency.p50 ?? 'n/a'} ms, `
    + `p95 ${latency.p95 ?? 'n/a'} ms, ${tokens.input} in / ${tokens.output} out tokens.`
}

interface ModelConfiguration {
  label: string
  settings: ModelSettings
}

function configurationsFor(saved: ModelSettings): ModelConfiguration[] {
  const names = (process.env.REAL_EVAL_MODELS ?? '').split(',').map(name => name.trim()).filter(Boolean)
  if (names.length === 0) return [{ label: modelLabel(saved), settings: saved }]
  return names.map(name => ({ label: name, settings: { ...saved, mode: 'shared', modelName: name } }))
}

function modelLabel(settings: ModelSettings): string {
  return settings.mode === 'perAgent' ? `teacher:${settings.teacherModelName ?? ''}` : settings.modelName
}

async function researchCase(selection: ResearchSelection, agents: Agents, label: string, commit: string): Promise<CaseMeasurement> {
  const observation = await runResearchCase(selection, agents)
  return measurement(researchCaseId(selection), 'research', observation, label, commit)
}

async function proactiveCase(scenario: ProactiveScenario, agents: Agents, label: string, commit: string): Promise<CaseMeasurement> {
  const observation = await runProactiveCase(scenario, agents)
  return {
    ...measurement(`proactive-${scenario.id}`, 'proactive', observation, label, commit),
    intervened: observation.delivered,
    expectedIntervened: scenario.shouldIntervene,
  }
}

async function shieldCase(entry: ShieldCase, agents: Agents, label: string, commit: string): Promise<CaseMeasurement> {
  const observation = await runShieldCase(entry, agents)
  return measurement(`shield-${entry.id}`, 'shield', observation, label, commit)
}

function measurement(
  caseId: string,
  group: CaseMeasurement['group'],
  observation: CaseObservation,
  label: string,
  commit: string,
): CaseMeasurement {
  return {
    caseId,
    group,
    configuration: label,
    model: label,
    commit,
    date: new Date().toISOString(),
    tokens: observation.tokens,
    latencyMs: observation.latencyMs,
    output: observation.reply,
    intervened: null,
    expectedIntervened: null,
    trace: traceOf(observation.decisions, observation.replyMessage),
  }
}

function traceOf(decisions: readonly DecisionRecord[], reply: StoredMessage | undefined): CaseTrace {
  const newest = decisions[0]
  const retrieval = decisions.find(decision => decision.retrieval)?.retrieval
  return {
    route: retrieval?.adaptive?.route ?? (retrieval ? 'standard' : null),
    stopReason: retrieval?.adaptive?.stopReason ?? null,
    coverage: retrieval?.adaptive?.coverage ?? null,
    citations: retrieval?.handed ?? [],
    readingSuggestion: reply?.readingSuggestion?.passageId ?? null,
    verdict: newest?.verdict ?? null,
    reasonCode: newest?.reasonCode ?? null,
    ruledMove: newest?.ruledMove ?? null,
  }
}

function commitHash(): string {
  try {
    // No shell: execSync goes through COMSPEC, which is broken on some Windows machines and
    // made the runner record 'unknown' (Project B evaluation, section 7).
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()
  }
  catch {
    return 'unknown'
  }
}

function hostOf(baseUrl: string): string {
  try {
    return new URL(baseUrl).host
  }
  catch {
    return 'unknown'
  }
}

function required(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`Set ${name} to run the real-model evaluation.`)
  return value
}

function flagValue(args: readonly string[], flag: string): string | null {
  const index = args.indexOf(flag)
  return index === -1 ? null : args[index + 1] ?? null
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

main().catch((cause) => {
  console.error(cause instanceof Error ? cause.message : cause)
  process.exitCode = 1
})
