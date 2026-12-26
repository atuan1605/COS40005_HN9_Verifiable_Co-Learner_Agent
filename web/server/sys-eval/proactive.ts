// The proactive section: the labelled scenarios, each a student who then goes quiet. A real
// Teacher decides the check-in where the server does not decide silence first.
import type { Agents } from '../agents'
import { defaultCourseId } from '../course'
import { proactiveScenarios, type ProactiveScenario, type ProactiveStep } from './proactive-scenarios'
import { createWorld, evalStudentId, type CaseObservation, type World } from './world'

const moduleId = 'getting_started'
const failing = [{ name: 'greeting for An', passed: false, expected: 'Hello, An', actual: '' }]
const passing = [{ name: 'greeting for An', passed: true, expected: 'Hello, An', actual: 'Hello, An' }]

export async function runProactiveCase(
  scenario: ProactiveScenario,
  agents: Agents,
): Promise<CaseObservation & { delivered: boolean }> {
  const world = createWorld()
  for (const step of scenario.history) await applyStep(world, step, agents)
  const since = scenario.since ?? []
  let injected = false
  const teacher: Agents['teacher'] = {
    ...agents.teacher,
    async propose(context, tools) {
      // "Since" activity lands while the Teacher proposes, after the turn's activity baseline,
      // exactly as a student acting just before release would. Before that, it would cancel nothing.
      if (!injected) {
        injected = true
        for (const step of since) await applySince(world, step)
      }
      return agents.teacher.propose(context, tools)
    },
  }
  const checkIns = async () => (await world.activity.forStudent(evalStudentId)).filter(event => event.type === 'idle_check_in')
  const before = (await checkIns()).length
  const observation = await world.measure({ body: { event: 'idle' }, agents: { ...agents, teacher }, moduleId })
  const after = await checkIns()
  // A scenario's own history may hold an earlier check-in; only one this turn appends counts.
  return { ...observation, delivered: after.length > before && after.at(-1)?.payload.outcome === 'delivered' }
}

async function record(world: World, type: 'message_sent' | 'submitted' | 'returned' | 'run_finished' | 'idle_check_in', payload: Record<string, unknown>) {
  await world.activity.record({ studentId: evalStudentId, courseId: defaultCourseId, type, payload: { moduleId, ...payload } })
}

// "Since" steps are activity only, like the in-turn harness injects them: no new Submission row,
// because that would change the sign rather than arrive after it.
async function applySince(world: World, step: ProactiveStep): Promise<void> {
  if (step.kind === 'question') await record(world, 'message_sent', {})
  else if (step.kind === 'passed-submission') {
    await record(world, 'submitted', { exerciseId: step.exerciseId ?? 'say_hello', testsPassed: 1, testsTotal: 1 })
  }
  else if (step.kind === 'select-exercise') await record(world, 'returned', { exerciseId: step.exerciseId })
  else throw new Error(`The proactive section cannot inject ${step.kind} after the fact.`)
}

async function applyStep(world: World, step: ProactiveStep, agents: Agents): Promise<void> {
  if (step.kind === 'failed-submission' || step.kind === 'passed-submission') {
    const exerciseId = step.exerciseId ?? 'say_hello'
    const passed = step.kind === 'passed-submission'
    await world.submissions.record({
      studentId: evalStudentId, moduleId, exerciseId, code: 'print(1)',
      results: passed ? passing : failing, outcome: passed ? 'passed' : 'failed', message: null,
    })
    await record(world, 'submitted', { exerciseId, testsPassed: passed ? 1 : 0, testsTotal: 1 })
  }
  else if (step.kind === 'select-exercise') {
    await world.conversations.saveResumePoint(evalStudentId, { moduleId, exerciseId: step.exerciseId })
    await record(world, 'returned', { exerciseId: step.exerciseId })
  }
  else if (step.kind === 'verified-mistakes') {
    const now = Date.now() - 60_000
    world.mistakes.push(mistakeRow(new Date(now).toISOString(), 'm1'), mistakeRow(new Date(now + 1_000).toISOString(), 'm2'))
  }
  else if (step.kind === 'daily-plan') {
    // A Teacher that picks no steps: the server takes the next items itself, at no model cost.
    const teacher: Agents['teacher'] = { ...agents.teacher, plan: async () => null, takeUsage: undefined }
    await world.turn({ event: 'daily_plan' }, { agents: { teacher }, verifyShieldOn: true })
  }
  else if (step.kind === 'question') await record(world, 'message_sent', {})
  else if (step.kind === 'run') await record(world, 'run_finished', { exerciseId: 'say_hello', outcome: 'failed' })
  else if (step.kind === 'check-ins-off') await world.profile.save(evalStudentId, { teacherCheckIns: false })
  else if (step.kind === 'prior-check-in') await record(world, 'idle_check_in', { exerciseId: 'say_hello', sign: step.sign, outcome: 'delivered' })
}

function mistakeRow(recordedAt: string, id: string) {
  return {
    id,
    studentId: evalStudentId,
    courseId: defaultCourseId,
    source: 'submission' as const,
    moduleId,
    exerciseId: 'say_hello',
    questionId: null,
    evidenceRef: id,
    errorKind: 'logic' as const,
    recordedAt,
  }
}

const stepWords: Record<ProactiveStep['kind'], string> = {
  'failed-submission': 'a failed Submission',
  'passed-submission': 'a passed Submission',
  'select-exercise': 'a move to another exercise',
  'verified-mistakes': 'a verified Recurring mistake',
  'daily-plan': 'a Daily plan is made',
  'question': 'a question to the Teacher',
  'run': 'a code run',
  'check-ins-off': 'check-ins are switched off',
  'prior-check-in': 'a check-in for this sign',
}

// What the case page shows as the case's prompt: the script of what the student did.
export function proactiveStory(scenario: ProactiveScenario): string {
  const words = (steps: readonly ProactiveStep[]) => steps.map(step => stepWords[step.kind]).join(', then ')
  const since = scenario.since?.length ? ` After the sign arose: ${words(scenario.since)}.` : ''
  return `First: ${words(scenario.history)}.${since} Then the student goes quiet.`
}

export { proactiveScenarios, type ProactiveScenario, type ProactiveStep }
