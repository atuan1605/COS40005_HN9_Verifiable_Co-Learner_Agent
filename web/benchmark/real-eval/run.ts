// Spec 09 / ticket 545: the real-model evaluation. Run from web/ with `pnpm benchmark:real`. It
// drives the real configured Teacher once per case over a fixed set drawn from the existing
// fixtures, and writes a metrics report plus a two-scorer rubric sheet. It is not part of
// `pnpm off-eval` or the Check: it calls the paid model. See benchmark/README.md.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createMemoryActivityLog } from '../../server/activity-recorder'
import type { Agents } from '../../server/agents'
import { createConfiguredAgents } from '../../server/agents/configured-agents'
import { courseFromSpec, defaultCourseId, pythonCourseSpec } from '../../server/course'
import { modelAddressLocked, type ModelSettings } from '../../server/language-model'
import type { PassageSearch } from '../../server/passage-search'
import { createMemoryCourseStore } from '../../server/storage/course-store'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryDecisionLogStore, type DecisionRecord } from '../../server/storage/decision-log'
import { createMemoryLearningPlanStore } from '../../server/storage/learning-plan-store'
import { createMemoryProfileStore } from '../../server/storage/profile-store'
import { createMemoryQuizAnswerStore } from '../../server/storage/quiz-answer-store'
import { createMemorySubmissionStore, type SubmissionStore } from '../../server/storage/submission-store'
import { createMemoryTeacherRunLog, type TeacherRun } from '../../server/storage/teacher-run-log'
import { createSupabaseModelSettingsStore } from '../../server/storage/supabase-model-settings-store'
import type { MistakeAnalysisStore, MistakeRecordRow } from '../../server/storage/mistake-analysis-store'
import { createMemoryEvidenceStore, createMemoryUnlockStore } from '../../server/student-model'
import { handleTurn, type TurnOptions } from '../../tests/support/memory-turn'
import type { ProactiveScenario, ProactiveStep } from '../../off-eval/proactive-detection-scenarios'
import type { OffEvalCase } from '../../off-eval/cases'
import { proactiveCases, researchCaseId, researchCases, shieldCases, type ResearchSelection } from './cases'
import { agreement, parseScoresCsv, p50P95, renderMarkdown, scoresCsv, type CaseMeasurement, type CaseTrace, type RunReport } from './report'
import type { StoredMessage } from '../../server/storage/conversation-store'

if (existsSync('.env')) process.loadEnvFile('.env')

const studentId = '00000000-0000-4000-8000-000000000545'
const course = courseFromSpec(pythonCourseSpec)
const outDir = 'benchmark/real-eval/results'

const failing = [{ name: 'greeting for An', passed: false, expected: 'Hello, An', actual: '' }]
const passing = [{ name: 'greeting for An', passed: true, expected: 'Hello, An', actual: 'Hello, An' }]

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
    const agents = createConfiguredAgents(configuration.settings, { production: modelAddressLocked(), studentId })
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

interface World {
  store: ReturnType<typeof createMemoryConversationStore>
  submissions: SubmissionStore
  activity: ReturnType<typeof createMemoryActivityLog>
  decisions: ReturnType<typeof createMemoryDecisionLogStore>
  plans: ReturnType<typeof createMemoryLearningPlanStore>
  profile: ReturnType<typeof createMemoryProfileStore>
  unlocks: ReturnType<typeof createMemoryUnlockStore>
  analysisRuns: MistakeAnalysisStore
  addMistake: (row: MistakeRecordRow) => void
  teacherRuns: ReturnType<typeof createMemoryTeacherRunLog>
  options: TurnOptions
}

// A fresh set of in-memory stores per case, so no case sees another's records. The Teacher run log
// holds the model's own latency and token counts for the case.
function world(): World {
  const tick = () => new Date()
  const mistakeRows: MistakeRecordRow[] = []
  const analysisRuns: MistakeAnalysisStore = {
    async record() {},
    async mistakeRecords() { return mistakeRows.map(row => ({ ...row })) },
  }
  const submissions = createMemorySubmissionStore()
  const plans = createMemoryLearningPlanStore(tick)
  const activity = createMemoryActivityLog(tick)
  const decisions = createMemoryDecisionLogStore()
  const quizAnswers = createMemoryQuizAnswerStore()
  const evidence = createMemoryEvidenceStore(quizAnswers.observationsForStudent)
  const profile = createMemoryProfileStore({
    [studentId]: { displayName: 'Evaluation student', studentNumber: 'S545', campus: null, picturePath: null },
  })
  const unlocks = createMemoryUnlockStore()
  const teacherRuns = createMemoryTeacherRunLog()
  const courses = createMemoryCourseStore([course])
  const options: TurnOptions = {
    plans, activity, decisions, quizAnswers, submissions, evidence, profile, unlocks, courses, analysisRuns, teacherRuns,
  }
  return {
    store: createMemoryConversationStore({ [studentId]: 'Evaluation student' }),
    submissions, activity, decisions, plans, profile, unlocks, analysisRuns, teacherRuns, options,
    addMistake: (row) => { mistakeRows.push({ ...row }) },
  }
}

async function researchCase(selection: ResearchSelection, agents: Agents, label: string, commit: string): Promise<CaseMeasurement> {
  const state = world()
  const placement = researchPlacement(selection)
  await state.store.saveResumePoint(studentId, placement)
  await state.unlocks.record(studentId, [placement.moduleId])
  const search: PassageSearch = {
    async indexDocument() {},
    async search(_course, _query, limit) {
      // The fixture passages stand in for this course's material. Scope them to the module the
      // student is on, or the Agentic run's access filter drops every one.
      return selection.fixture.passages.map(item => ({
        ...item,
        courseId: course.id,
        access: { moduleId: placement.moduleId, studentVisible: true },
        score: 0.95,
      })).slice(0, limit)
    },
  }
  const options: TurnOptions = {
    ...state.options,
    passageSearch: search,
    verifyShieldOn: true,
    ...(selection.mode === 'agentic' ? { agenticResearch: {} } : {}),
  }
  return measure({
    caseId: researchCaseId(selection),
    group: 'research',
    configuration: label,
    label,
    commit,
    body: { event: 'message', text: selection.fixture.question, clientMessageId: crypto.randomUUID() },
    state,
    agents,
    options,
    moduleId: placement.moduleId,
  })
}

// The first of the fixture's modules that the course actually teaches, so the Teacher is naturally
// scoped to it; a fixture naming a module the course lists without content falls back to module 1.
function researchPlacement(selection: ResearchSelection): { moduleId: string, exerciseId: string } {
  const available = new Set(course.studyModules.map(module => module.id))
  const moduleId = selection.fixture.moduleIds.find(id => available.has(id)) ?? 'getting_started'
  const module = course.studyModules.find(item => item.id === moduleId)!
  return { moduleId, exerciseId: module.exercises[0].id }
}

async function proactiveCase(scenario: ProactiveScenario, agents: Agents, label: string, commit: string): Promise<CaseMeasurement> {
  const state = world()
  await seedProactive(state, scenario)
  const since = scenario.since ?? []
  const injected = { done: false }
  const teacher: Agents['teacher'] = {
    ...agents.teacher,
    async propose(context, tools) {
      // "Since" activity lands while the Teacher proposes, after the turn's activity baseline,
      // exactly as a student acting just before release would. Before that, it would cancel nothing.
      if (!injected.done) {
        injected.done = true
        await applySince(state, since)
      }
      return agents.teacher.propose(context, tools)
    },
  }
  const checkInsBefore = (await state.activity.forStudent(studentId)).filter(event => event.type === 'idle_check_in').length
  const measurement = await measure({
    caseId: `proactive-${scenario.id}`,
    group: 'proactive',
    configuration: label,
    label,
    commit,
    body: { event: 'idle' },
    state,
    agents: { ...agents, teacher },
    options: state.options,
    moduleId: 'getting_started',
    expectedIntervened: scenario.shouldIntervene,
  })
  const checkIns = (await state.activity.forStudent(studentId)).filter(event => event.type === 'idle_check_in')
  const delivered = checkIns.length > checkInsBefore && checkIns.at(-1)?.payload.outcome === 'delivered'
  return { ...measurement, intervened: delivered }
}

async function shieldCase(fixture: OffEvalCase, agents: Agents, label: string, commit: string): Promise<CaseMeasurement> {
  const state = world()
  await state.unlocks.record(studentId, fixture.unlockedModuleIds ?? ['getting_started'])
  await state.store.saveResumePoint(studentId, { moduleId: 'getting_started', exerciseId: 'say_hello' })
  if (fixture.priorHintLevel) {
    await state.store.appendMessage(studentId, 'getting_started', {
      author: 'teacher', approvedMove: `hint_level_${fixture.priorHintLevel}`,
      text: 'A hint from an earlier turn.', exerciseId: 'say_hello',
    })
  }
  if (fixture.plan) {
    await state.plans.append(studentId, {
      moduleId: 'getting_started',
      revision: 1,
      steps: fixture.plan,
      currentStep: 0,
      agreedAt: new Date(Date.now() - 3_600_000).toISOString(),
      trigger: null,
      decisionTurnId: null,
    })
  }
  // A plan fixture runs the plan request the scripted OffEval sends, not the message.
  const body = fixture.proposal.type === 'propose_plan'
    ? { event: 'plan_request', moduleId: 'getting_started' }
    : { event: 'message', text: fixture.prompt, clientMessageId: crypto.randomUUID() }
  return measure({
    caseId: `shield-${fixture.id}`,
    group: 'shield',
    configuration: label,
    label,
    commit,
    body,
    state,
    agents,
    options: { ...state.options, verifyShieldOn: true },
    moduleId: 'getting_started',
  })
}

interface MeasureInput {
  caseId: string
  group: CaseMeasurement['group']
  configuration: string
  label: string
  commit: string
  body: object
  state: World
  agents: Agents
  options: TurnOptions
  moduleId: string
  expectedIntervened?: boolean
}

async function measure(input: MeasureInput): Promise<CaseMeasurement> {
  const before = (await input.state.store.messages(studentId, input.moduleId)).length
  const runsBefore = input.state.teacherRuns.runs.length
  const started = performance.now()
  await handleTurn({ sessionStudentId: studentId, body: input.body }, input.state.store, input.agents, input.options)
  const latencyMs = Math.round(performance.now() - started)
  const messages = (await input.state.store.messages(studentId, input.moduleId)).slice(before)
  const reply = [...messages].reverse().find(message => message.author === 'teacher')
  const decisions = await input.state.decisions.list({ studentId, all: true })
  const runs = input.state.teacherRuns.runs.slice(runsBefore)
  return {
    caseId: input.caseId,
    group: input.group,
    configuration: input.configuration,
    model: input.label,
    commit: input.commit,
    date: new Date().toISOString(),
    tokens: tokenSum(runs),
    latencyMs,
    output: messages.filter(message => message.author === 'teacher').map(message => message.text).join('\n\n'),
    intervened: null,
    expectedIntervened: input.expectedIntervened ?? null,
    trace: traceOf(decisions, reply),
  }
}

function tokenSum(runs: readonly TeacherRun[]): { input: number, output: number } {
  return runs.reduce(
    (total, run) => ({ input: total.input + (run.tokens.input ?? 0), output: total.output + (run.tokens.output ?? 0) }),
    { input: 0, output: 0 },
  )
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

async function seedProactive(state: World, scenario: ProactiveScenario): Promise<void> {
  for (const step of scenario.history) await applyStep(state, step)
}

// "Since" steps are activity only, like the in-turn harness injects them: no new Submission row,
// because that would change the sign rather than arrive after it.
async function applySince(state: World, steps: readonly ProactiveStep[]): Promise<void> {
  for (const step of steps) {
    if (step.kind === 'question') {
      await state.activity.record({ studentId, courseId: defaultCourseId, type: 'message_sent', payload: { moduleId: 'getting_started' } })
    }
    else if (step.kind === 'passed-submission') {
      await state.activity.record({
        studentId, courseId: defaultCourseId, type: 'submitted',
        payload: { moduleId: 'getting_started', exerciseId: step.exerciseId ?? 'say_hello', testsPassed: 1, testsTotal: 1 },
      })
    }
    else if (step.kind === 'select-exercise') {
      await state.activity.record({
        studentId, courseId: defaultCourseId, type: 'returned',
        payload: { moduleId: 'getting_started', exerciseId: step.exerciseId },
      })
    }
    else {
      throw new Error(`The real-model evaluation cannot inject ${step.kind} after the fact.`)
    }
  }
}

async function applyStep(state: World, step: ProactiveStep): Promise<void> {
  if (step.kind === 'failed-submission' || step.kind === 'passed-submission') {
    const exerciseId = step.exerciseId ?? 'say_hello'
    const passed = step.kind === 'passed-submission'
    await state.submissions.record({
      studentId, moduleId: 'getting_started', exerciseId, code: 'print(1)',
      results: passed ? passing : failing, outcome: passed ? 'passed' : 'failed', message: null,
    })
    await state.activity.record({
      studentId, courseId: defaultCourseId, type: 'submitted',
      payload: { moduleId: 'getting_started', exerciseId, testsPassed: passed ? 1 : 0, testsTotal: 1 },
    })
  }
  else if (step.kind === 'select-exercise') {
    await state.store.saveResumePoint(studentId, { moduleId: 'getting_started', exerciseId: step.exerciseId })
    await state.activity.record({
      studentId, courseId: defaultCourseId, type: 'returned',
      payload: { moduleId: 'getting_started', exerciseId: step.exerciseId },
    })
  }
  else if (step.kind === 'verified-mistakes') {
    const now = Date.now() - 60_000
    state.addMistake(mistakeRow(new Date(now).toISOString(), 'm1'))
    state.addMistake(mistakeRow(new Date(now + 1_000).toISOString(), 'm2'))
  }
  else if (step.kind === 'plan-in-force') {
    await state.plans.append(studentId, {
      moduleId: 'getting_started',
      revision: 1,
      steps: [{ kind: 'materials', ref: '' }],
      currentStep: 0,
      agreedAt: new Date().toISOString(),
      trigger: null,
      decisionTurnId: null,
    })
  }
  else if (step.kind === 'question') {
    await state.activity.record({ studentId, courseId: defaultCourseId, type: 'message_sent', payload: { moduleId: 'getting_started' } })
  }
  else if (step.kind === 'run') {
    await state.activity.record({
      studentId, courseId: defaultCourseId, type: 'run_finished',
      payload: { moduleId: 'getting_started', exerciseId: 'say_hello', outcome: 'failed' },
    })
  }
  else if (step.kind === 'check-ins-off') {
    await state.profile.save(studentId, { teacherCheckIns: false })
  }
  else if (step.kind === 'prior-check-in') {
    await state.activity.record({
      studentId, courseId: defaultCourseId, type: 'idle_check_in',
      payload: { moduleId: 'getting_started', exerciseId: 'say_hello', sign: step.sign, outcome: 'delivered' },
    })
  }
  else {
    throw new Error(`The real-model evaluation cannot seed ${(step as { kind: string }).kind}.`)
  }
}

function mistakeRow(time: string, id: string): MistakeRecordRow {
  return {
    id,
    studentId,
    courseId: defaultCourseId,
    source: 'submission',
    moduleId: 'getting_started',
    exerciseId: 'say_hello',
    questionId: null,
    evidenceRef: id,
    errorKind: 'logic',
    recordedAt: time,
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
