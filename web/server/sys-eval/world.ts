// A fresh in-memory world for one case of a language model section: the real turn on stores that
// are thrown away afterwards. Nothing a case does is kept.
import { createMemoryActivityLog } from '../activity-recorder'
import type { Agents } from '../agents'
import { courseFromSpec, pythonCourseSpec } from '../course'
import { createMemoryConversationStore, type StoredMessage } from '../storage/conversation-store'
import { createMemoryCourseStore } from '../storage/course-store'
import { createMemoryDailyPlanStore } from '../storage/daily-plan-store'
import { createMemoryDecisionLogStore, type DecisionRecord } from '../storage/decision-log'
import type { MistakeRecordRow } from '../storage/mistake-analysis-store'
import { createMemoryProfileStore } from '../storage/profile-store'
import { createMemoryQuizAnswerStore } from '../storage/quiz-answer-store'
import { createMemorySubmissionStore } from '../storage/submission-store'
import { createMemoryTeacherRunLog } from '../storage/teacher-run-log'
import { createMemoryEvidenceStore, createMemoryUnlockStore } from '../student-model'
import { handleTurn } from '../turn/handle-turn'
import { createMemoryTurnEnvironment } from '../turn/memory-turn-environment'
import type { TurnEnvironment, TurnModel } from '../turn/turn-environment'
import type { VerifyShieldRuleSettings } from '../../shared/verify-shield-rules'
import { observeAgents } from './observed-agents'

// The invented student every case is about.
export const evalStudentId = '00000000-0000-4000-8000-000000000545'
export const evalCourse = courseFromSpec(pythonCourseSpec)

export interface CaseObservation {
  // Every Teacher message the measured turn wrote.
  reply: string
  replyMessage: StoredMessage | undefined
  tokens: { input: number, output: number }
  modelCalled: boolean
  latencyMs: number
  // Model failures the turn swallowed.
  errors: unknown[]
  // Newest first.
  decisions: DecisionRecord[]
}

export function createWorld() {
  // Seeding may set the clock back, so that what happened before the case lies in the past.
  let offset = 0
  const tick = () => new Date(Date.now() + offset)
  const mistakes: MistakeRecordRow[] = []
  const quizAnswers = createMemoryQuizAnswerStore()
  const stores = {
    conversations: createMemoryConversationStore({ [evalStudentId]: 'Evaluation student' }),
    courses: createMemoryCourseStore([evalCourse]),
    submissions: createMemorySubmissionStore(),
    dailyPlans: createMemoryDailyPlanStore(tick),
    activity: createMemoryActivityLog(tick),
    decisions: createMemoryDecisionLogStore(),
    quizAnswers,
    evidence: createMemoryEvidenceStore(quizAnswers.observationsForStudent),
    profile: createMemoryProfileStore({
      [evalStudentId]: { displayName: 'Evaluation student', studentNumber: 'S545', campus: null, picturePath: null },
    }),
    unlocks: createMemoryUnlockStore(),
    teacherRuns: createMemoryTeacherRunLog(),
    analysisRuns: {
      async record() {},
      async mistakeRecords() { return mistakes.map(row => ({ ...row })) },
    },
  }
  const environment = createMemoryTurnEnvironment(stores)

  const turn = (body: object, model: TurnModel, extra: Partial<TurnEnvironment> = {}) =>
    handleTurn({ sessionStudentId: evalStudentId, body }, { ...environment, ...extra }, model)

  // Runs the one turn a case is about, and reads what it did.
  async function measure(options: {
    body: object
    agents: Agents
    moduleId: string
    ruleSettings?: VerifyShieldRuleSettings
    environment?: Partial<TurnEnvironment>
  }): Promise<CaseObservation> {
    const observed = observeAgents(options.agents)
    const before = (await stores.conversations.messages(evalStudentId, options.moduleId)).length
    const runsBefore = stores.teacherRuns.runs.length
    const started = performance.now()
    // The VerifyShield is on for every section, whatever the saved switch says.
    await turn(options.body, { agents: observed.agents, verifyShieldOn: true, ruleSettings: options.ruleSettings }, options.environment)
    const latencyMs = Math.round(performance.now() - started)
    const written = (await stores.conversations.messages(evalStudentId, options.moduleId))
      .slice(before)
      .filter(message => message.author === 'teacher')
    const runs = stores.teacherRuns.runs.slice(runsBefore)
    return {
      reply: written.map(message => message.text).join('\n\n'),
      replyMessage: written.at(-1),
      tokens: runs.reduce(
        (total, run) => ({ input: total.input + (run.tokens.input ?? 0), output: total.output + (run.tokens.output ?? 0) }),
        { input: 0, output: 0 },
      ),
      modelCalled: observed.called,
      latencyMs,
      errors: observed.errors,
      decisions: await stores.decisions.list({ studentId: evalStudentId, all: true }),
    }
  }

  return { ...stores, mistakes, turn, measure, setClockOffset: (milliseconds: number) => { offset = milliseconds } }
}

export type World = ReturnType<typeof createWorld>
