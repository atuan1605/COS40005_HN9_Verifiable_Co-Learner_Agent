import { researchFindingsFor, type TeacherContext } from '../agents'
import { buildPlanningBrief, type BriefModule, type PlanningBrief } from '../co-learner'
import type { LearningPattern } from '../learning-pattern'
import { planProgress, planTriggers, type LearningPlan, type PlanStep } from '../learning-plan'
import type { NewLearningPlan } from '../storage/learning-plan-store'
import { passageRecord, type ReadingSuggestion, type ResearchFindings } from '../../shared/turn'
import { nameOfModule, noSeenWork, planRecordsFor, teacherContext, turnClock, type Placement, type SeenWork, type StudentTurn, type TeachingTurn } from './student-turn'
import { recordPlanningBrief } from './turn-decisions'
import { proposePlan } from './teacher-reply'

// The Teacher's plan for the current module: proposed, agreed and revised, each as a new row.

// Has the Teacher propose a plan for the current module, unless one
// is already in force. The plan reaches the student only through the
// VerifyShield: a plan it blocks, or an answer that is not a plan, stores
// nothing. The plan changes no mastery: it reads the records and writes only
// the plan.
export async function ensurePlan(turn: TeachingTurn, work?: { context: TeacherContext, seen: SeenWork }): Promise<LearningPlan | null> {
  const { studentId, placement, standing, environment: { plans } } = turn
  if (!plans) return null
  const existing = await plans.latest(studentId, placement.module.id)
  // A plan whose steps were all retired (ADR 0015) is no plan: a new one is proposed after it.
  if (existing && !existing.allStepsRetired) return existing

  const seen = work?.seen ?? noSeenWork()
  const context = work?.context ?? await teacherContext(turn, seen)
  // The Co-learner writes the brief the plan is built from, before the Teacher is asked for it.
  const turnId = crypto.randomUUID()
  const brief = await planningBriefFor(turn, context.learning.learningPattern)
  context.learning.planningBrief = brief
  context.researchFindings = researchFindingsForPlan(placement, (!context.research || context.research.stopReason === 'sufficient') && standing.unlockedModuleIds.includes(placement.module.id)
    ? context.passages.map(passage => ({
      passageId: passage.id,
      documentTitle: passage.documentTitle,
      section: passage.section,
      page: passage.page,
    }))
    : [])
  await recordPlanningBrief(turn, turnId, brief, context.learning.learningPattern)
  const steps = await proposePlan(turn, { turnId, context, seen })
  if (!steps) return null
  const plan: NewLearningPlan = {
    moduleId: placement.module.id,
    revision: (existing?.revision ?? 0) + 1,
    steps: withReadings(steps, context.researchFindings),
    currentStep: 0,
    agreedAt: null,
    trigger: null,
    decisionTurnId: turnId,
  }
  try {
    await plans.append(studentId, plan)
  }
  catch (cause) {
    // Another request can propose the same revision while the model is working.
    const latest = await plans.latest(studentId, placement.module.id)
    if (latest && latest.revision >= plan.revision) return latest
    throw cause
  }
  return plans.latest(studentId, placement.module.id)
}

// Agreeing is a new revision with the time it was agreed, so no stored
// revision is ever rewritten. A module with no plan, or one already
// agreed, changes nothing; so does a plan whose steps were all retired (ADR 0015).
export async function agreePlan(turn: StudentTurn): Promise<void> {
  const { studentId, placement, environment } = turn
  const plan = await environment.plans?.latest(studentId, placement.module.id)
  if (!environment.plans || !plan || plan.agreedAt !== null || plan.allStepsRetired) return
  const agreedAt = turnClock(environment).toISOString()
  const agreed = { ...plan, revision: plan.revision + 1, agreedAt, createdAt: agreedAt }
  const records = await planRecordsFor(turn)
  await environment.plans.append(studentId, {
    moduleId: agreed.moduleId,
    revision: agreed.revision,
    steps: agreed.steps,
    // The step the student is on when they agree, from their records.
    currentStep: planProgress(agreed, records, placement.course.failuresBeforeRevision).currentStep,
    agreedAt,
    trigger: currentTriggers(plan.trigger),
    decisionTurnId: plan.decisionTurnId,
  })
  await environment.activity.record({
    studentId,
    courseId: environment.courseId,
    type: 'plan_agreed',
    payload: { moduleId: placement.module.id },
  })
}

// What a revision needs whenever the plan in force has a trigger, built before the Teacher proposes
// so the revision can quote it. The brief is stored only when the Teacher actually revises the plan,
// so a turn that answers a question writes none.
export async function prepareRevision(turn: StudentTurn, context: TeacherContext): Promise<PlanningBrief | null> {
  if (!context.plan || context.plan.triggers.length === 0) return null
  // The plan in force's readings become this turn's research findings, so a
  // revision can keep the reading on a materials step it leaves unchanged.
  const readings = context.plan.steps.flatMap(step => step.reading ? [{ ...step.reading }] : [])
  const brief = await planningBriefFor(turn, context.learning.learningPattern)
  context.learning.planningBrief = brief
  context.researchFindings = researchFindingsForPlan(turn.placement, readings)
  return brief
}

// Writes the revision a ruled revise_plan asks for, as a new row that keeps what
// the student agreed to. It says what brought it about and which turn's decision
// ruled on it. Nothing is written for a module with no plan.
export async function reviseTurnPlan(turn: StudentTurn, context: TeacherContext, steps: readonly PlanStep[], turnId: string): Promise<void> {
  const { studentId, placement, environment } = turn
  const plans = environment.plans
  const current = await plans?.latest(studentId, placement.module.id)
  if (!plans || !current) return
  const candidate: LearningPlan = {
    ...current,
    revision: current.revision + 1,
    steps: withReadings(steps, context.researchFindings),
    createdAt: (turnClock(environment)).toISOString(),
  }
  const records = await planRecordsFor(turn, { pattern: context.learning.learningPattern })
  await plans.append(studentId, {
    moduleId: candidate.moduleId,
    revision: candidate.revision,
    steps: candidate.steps,
    currentStep: planProgress(candidate, records, placement.course.failuresBeforeRevision).currentStep,
    agreedAt: current.agreedAt,
    trigger: context.plan?.triggers.join(',') || null,
    decisionTurnId: turnId,
  })
}

// The Planning brief for this plan or revision: verified records across every
// unlocked module, as findings the plan's steps can give as their reasons.
async function planningBriefFor(turn: StudentTurn, pattern: LearningPattern): Promise<PlanningBrief> {
  const { studentId, placement, standing, environment } = turn
  const unlocked = new Set(standing.unlockedModuleIds)
  const modules: BriefModule[] = []
  for (const module of placement.course.modules) {
    if (!unlocked.has(module.id)) continue
    const content = placement.course.studyModules.find(item => item.id === module.id)
    if (!content) continue
    modules.push({
      id: module.id,
      name: module.name,
      exercises: content.exercises.map(exercise => ({ id: exercise.id, title: exercise.title })),
      quiz: content.quiz.map(question => ({ id: question.id, prompt: question.prompt })),
    })
  }
  const quizAnswers = (await Promise.all(modules.map(async module =>
    (await environment.quizAnswers.forStudentModule(studentId, module.id))
      .map(row => ({ moduleId: module.id, questionId: row.questionId, correct: row.correct })))))
    .flat()
  const activity = await environment.activity.forStudent(studentId)
  const approaches = activity.flatMap((event) => {
    if (event.type !== 'approach_written') return []
    const moduleId = typeof event.payload.moduleId === 'string' ? event.payload.moduleId : event.moduleId
    const exerciseId = typeof event.payload.exerciseId === 'string' ? event.payload.exerciseId : null
    if (!moduleId || !exerciseId || !unlocked.has(moduleId)) return []
    return [{ moduleId, exerciseId }]
  })
  // The brief from the student's verified records across the unlocked modules.
  return buildPlanningBrief({
    modules,
    weakSpots: pattern.weakSpots.map(spot => ({ moduleId: spot.moduleId, targets: spot.targets })),
    quizAnswers,
    masteries: standing.masteries,
    masteryThreshold: placement.course.masteryThreshold,
    approaches,
  })
}

// The research a Teacher plan or revision decision was built beside: one finding
// per passage, telling where it sits. Empty when the plan had no passage behind it.
function researchFindingsForPlan(placement: Placement, passages: readonly ReadingSuggestion[]): ResearchFindings {
  return researchFindingsFor(passages.map(passage => ({
    moduleId: placement.module.id,
    moduleName: nameOfModule(placement.course, placement.module.id),
    passage,
  })))
}

// Each step's reading gains where its passage is, from the research findings the
// VerifyShield checked it against.
function withReadings(steps: readonly PlanStep[], research: ResearchFindings | null): PlanStep[] {
  return steps.map((step) => {
    if (!step.reading) return { ...step }
    const finding = research?.findings.find(item => item.record === passageRecord(step.reading!.passageId))
    return finding
      ? { ...step, reading: { passageId: step.reading.passageId, documentTitle: finding.documentTitle, section: finding.section, page: finding.page } }
      : { ...step, reading: { passageId: step.reading.passageId } }
  })
}

// A stored trigger list without the triggers since retired (ADR 0015), or null when none is left.
function currentTriggers(trigger: string | null): string | null {
  const current: readonly string[] = planTriggers
  return trigger?.split(',').filter(item => current.includes(item)).join(',') || null
}
