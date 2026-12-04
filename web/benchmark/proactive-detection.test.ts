import { expect, it } from 'vitest'
import type { CoLearner, LearningEvent, RecordedSign } from '../server/co-learner'
import type { TurnOptions } from '../server/turn/handle-turn'
import { createMemoryActivityLog } from '../server/activity-recorder'
import { courseFromSpec, pythonCourseSpec } from '../server/course'
import { createFakeSandbox } from '../server/sandbox'
import { createMemoryCourseStore } from '../server/storage/course-store'
import { createMemoryConversationStore } from '../server/storage/conversation-store'
import { createMemoryDecisionLogStore } from '../server/storage/decision-log'
import { createMemoryLearningPlanStore } from '../server/storage/learning-plan-store'
import { createMemoryProfileStore } from '../server/storage/profile-store'
import { createMemoryQuizAnswerStore } from '../server/storage/quiz-answer-store'
import { createMemorySubmissionStore } from '../server/storage/submission-store'
import type { MistakeAnalysisStore, MistakeRecordRow } from '../server/storage/mistake-analysis-store'
import { createMemoryEvidenceStore } from '../server/student-model'
import { handleTurn, learningEventInterventionEligible } from '../server/turn/handle-turn'
import { processLearningEvents } from '../server/turn/process-learning-events'
import { createFakeAgents } from '../tests/fake-agents'
import { proactiveScenarios, type ProactiveScenario, type ProactiveStep } from './proactive-detection-scenarios'

// Spec 09 / ticket 544: the labelled proactive set in the Check. Every scenario runs through the
// in-turn path (the idle turn's check-in) and the worker path (a Learning event, then the
// eligibility re-check ADR 0025 requires before a worker delivers). Detection accuracy counts the
// check-ins produced where one is due; false interventions count those produced where none is.
// The run fails below 80% detection or above one false intervention.

const studentId = '6f1b0c1e-5444-4444-8444-444444444444'
const courseId = 'intro_python'
const moduleId = 'getting_started'
const failing = [{ name: 'greeting for An', passed: false, expected: 'Hello, An', actual: '' }]
const passing = [{ name: 'greeting for An', passed: true, expected: 'Hello, An', actual: 'Hello, An' }]

interface Observation {
  scenario: ProactiveScenario
  path: 'turn' | 'worker'
  intervened: boolean
}

// One scenario's world. The clock moves forward a second per step so "since" records are always
// later than the situation they may cancel, and a delivered check-in is always later than the
// submissions it uses up.
function world(scenario: ProactiveScenario) {
  // Start a minute ahead of the real clock so a check-in's time is always later than the
  // Submissions it uses up, even if this scenario runs slowly; each step then adds a second.
  let clock = Date.now() + 60_000
  const tick = () => new Date(clock += 1_000)
  // Fixed in the past so a later passing Submission is unambiguously later than the mistake.
  const mistakeTime = new Date(Date.now() - 60_000).toISOString()
  const mistakeRows: MistakeRecordRow[] = []
  const mistakeStore: MistakeAnalysisStore = {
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
    [studentId]: { displayName: 'An', studentNumber: 'S544', campus: null, picturePath: null },
  })
  let results = failing
  let armed = false
  let injected = false
  const injectSince = () => {
    if (!armed || injected) return
    injected = true
    for (const step of scenario.since ?? []) {
      if (step.kind === 'question') {
        void activity.record({ studentId, courseId, type: 'message_sent', payload: { moduleId } })
      }
      else if (step.kind === 'passed-submission') {
        void activity.record({
          studentId, courseId, type: 'submitted',
          payload: { moduleId, exerciseId: step.exerciseId ?? 'say_hello', testsPassed: 1, testsTotal: 1 },
        })
      }
      else if (step.kind === 'select-exercise') {
        void activity.record({
          studentId, courseId, type: 'returned',
          payload: { moduleId, exerciseId: step.exerciseId },
        })
      }
      else throw new Error(`The in-turn path cannot inject ${step.kind} after the fact.`)
    }
  }
  const agents = createFakeAgents({
    proposal: () => {
      injectSince()
      return { type: 'continue_plan' }
    },
    text: 'Want to look at it together?',
  })
  const conversation = createMemoryConversationStore({ [studentId]: 'An' })
  const options: TurnOptions = {
    plans,
    activity,
    decisions,
    quizAnswers,
    submissions,
    evidence,
    profile,
    sandbox: createFakeSandbox(() => ({ outcome: 'checked', results })),
    analysisRuns: mistakeStore,
    courses: createMemoryCourseStore([courseFromSpec(pythonCourseSpec)]),
  }
  const turn = (body: object) => handleTurn({ sessionStudentId: studentId, body }, conversation, agents, options)
  const submit = async (outcome: 'fail' | 'pass') => {
    results = outcome === 'fail' ? failing : passing
    await turn({ event: 'submission', code: 'print(1)', results })
  }
  // Arm the "since" injection only for the idle turn under test, so history turns are untouched.
  const arm = () => { armed = true }
  return { tick, mistakeTime, mistakeRows, turn, submit, arm, activity, plans, profile, conversation, options }
}

async function applyHistory(worldUnderTest: ReturnType<typeof world>, history: readonly ProactiveStep[]) {
  for (const step of history) {
    if (step.kind === 'failed-submission' || step.kind === 'passed-submission') {
      await worldUnderTest.submit(step.kind === 'failed-submission' ? 'fail' : 'pass')
    }
    else if (step.kind === 'select-exercise') {
      await worldUnderTest.turn({ event: 'select_exercise', exerciseId: step.exerciseId })
    }
    else if (step.kind === 'question') {
      await worldUnderTest.turn({ event: 'message', text: 'How do I print a greeting?', clientMessageId: crypto.randomUUID() })
    }
    else if (step.kind === 'run') {
      await worldUnderTest.activity.record({ studentId, courseId, type: 'run_finished', payload: { moduleId, exerciseId: 'say_hello', outcome: 'failed' } })
    }
    else if (step.kind === 'verified-mistakes') {
      worldUnderTest.mistakeRows.push(
        mistakeRow(worldUnderTest.mistakeTime, 'm1'),
        mistakeRow(new Date(Date.parse(worldUnderTest.mistakeTime) + 1_000).toISOString(), 'm2'),
      )
    }
    else if (step.kind === 'plan-in-force') {
      await worldUnderTest.plans.append(studentId, {
        moduleId,
        revision: 1,
        steps: [{ kind: 'materials', ref: '' }],
        currentStep: 0,
        agreedAt: worldUnderTest.tick().toISOString(),
        trigger: null,
        decisionTurnId: null,
      })
    }
    else if (step.kind === 'check-ins-off') {
      await worldUnderTest.profile.save(studentId, { teacherCheckIns: false })
    }
    else if (step.kind === 'prior-check-in') {
      await recordCheckIn(worldUnderTest, step.sign)
    }
    else throw new Error(`The history cannot hold ${step.kind}.`)
  }
}

function mistakeRow(time: string, id: string): MistakeRecordRow {
  return {
    id,
    studentId,
    courseId,
    source: 'submission',
    moduleId,
    exerciseId: 'say_hello',
    questionId: null,
    evidenceRef: id,
    errorKind: 'logic',
    recordedAt: time,
  }
}

async function recordCheckIn(worldUnderTest: ReturnType<typeof world>, sign: RecordedSign) {
  await worldUnderTest.activity.record({
    studentId,
    courseId,
    type: 'idle_check_in',
    payload: { moduleId, exerciseId: 'say_hello', sign, outcome: 'delivered' },
  })
}

// The in-turn path: replay the history, then let the idle turn decide. "Since" steps are applied
// while the Teacher proposes, so they land after the turn's activity baseline and can make the
// check-in stale, exactly as a student acting just before release would.
async function inTurn(scenario: ProactiveScenario): Promise<boolean> {
  const worldUnderTest = world(scenario)
  await applyHistory(worldUnderTest, scenario.history)
  const checkInsBefore = (await worldUnderTest.activity.forStudent(studentId)).filter(event => event.type === 'idle_check_in').length
  worldUnderTest.arm()
  await worldUnderTest.turn({ event: 'idle' })
  const checkIns = (await worldUnderTest.activity.forStudent(studentId)).filter(event => event.type === 'idle_check_in')
  // A scenario's own history may hold an earlier check-in; only one this turn appends counts.
  return checkIns.length > checkInsBefore && checkIns.at(-1)?.payload.outcome === 'delivered'
}

// The worker path: replay the history, queue one Learning event about the situation, apply the
// "since" activity, let processLearningEvents analyse it and then ask the eligibility re-check
// whether a check-in may still be delivered.
async function worker(scenario: ProactiveScenario): Promise<boolean> {
  const worldUnderTest = world(scenario)
  await applyHistory(worldUnderTest, scenario.history)
  const exerciseId = scenario.anchorExerciseId ?? 'say_hello'
  const anchor = await worldUnderTest.options.submissions.record({
    studentId, moduleId, exerciseId, code: 'print(1)', results: failing, outcome: 'failed', message: null,
  })
  const event: LearningEvent = {
    id: crypto.randomUUID(),
    kind: 'evidence',
    studentId,
    courseId,
    moduleId,
    exerciseId,
    evidenceRef: anchor.id,
    turnId: crypto.randomUUID(),
    stateVersion: null,
    schemaVersion: 1,
    createdAt: worldUnderTest.tick().toISOString(),
  }
  for (const step of scenario.since ?? []) {
    if (step.kind === 'question') {
      await worldUnderTest.activity.record({ studentId, courseId, type: 'message_sent', payload: { moduleId } })
    }
    else if (step.kind === 'passed-submission') {
      await worldUnderTest.activity.record({
        studentId, courseId, type: 'submitted',
        payload: { moduleId, exerciseId: step.exerciseId ?? 'say_hello', testsPassed: 1, testsTotal: 1 },
      })
    }
    else if (step.kind === 'select-exercise') {
      await worldUnderTest.conversation.saveResumePoint(studentId, { moduleId, exerciseId: step.exerciseId })
      await worldUnderTest.activity.record({
        studentId, courseId, type: 'returned',
        payload: { moduleId, exerciseId: step.exerciseId },
      })
    }
    else throw new Error(`The worker path cannot apply ${step.kind} after the event.`)
  }
  const options = { ...worldUnderTest.options, coLearner: silentCoLearner() }
  const { failed } = await processLearningEvents([{ messageId: event.id, body: event }], {
    store: worldUnderTest.conversation,
    options,
  })
  if (failed.length > 0) throw new Error(`The worker could not process the event for ${scenario.id}.`)
  return learningEventInterventionEligible(event, worldUnderTest.conversation, options)
}

function silentCoLearner(): CoLearner {
  return {
    async analyseEvidence() { return null },
    async analyseMessage() { return null },
    learningContext: async () => { throw new Error('The benchmark does not build a Learning context.') },
    readMastery: async () => { throw new Error('The benchmark does not read mastery.') },
  }
}

it('detects the labelled proactive scenarios on both paths and fails below the thresholds', async () => {
  const observations: Observation[] = []
  for (const scenario of proactiveScenarios) {
    observations.push({ scenario, path: 'turn', intervened: await inTurn(scenario) })
    observations.push({ scenario, path: 'worker', intervened: await worker(scenario) })
  }

  const due = observations.filter(observation => observation.scenario.shouldIntervene)
  const detected = due.filter(observation => observation.intervened)
  const falseInterventions = observations.filter(observation => !observation.scenario.shouldIntervene && observation.intervened)
  const accuracy = detected.length / due.length
  const wrong = observations.filter(observation => observation.intervened !== observation.scenario.shouldIntervene)

  console.log(
    `Proactive detection: ${(accuracy * 100).toFixed(1)}% (${detected.length}/${due.length}), `
    + `${falseInterventions.length} false intervention(s) out of ${observations.length - due.length} silent cases, `
    + `${proactiveScenarios.length} scenarios on 2 paths.`,
  )

  expect(wrong.map(observation => `${observation.scenario.id} (${observation.path}) expected ${observation.scenario.shouldIntervene ? 'a check-in' : 'silence'}`)).toEqual([])
  expect(accuracy).toBeGreaterThanOrEqual(0.8)
  expect(falseInterventions.length).toBeLessThanOrEqual(1)
}, 30_000)
