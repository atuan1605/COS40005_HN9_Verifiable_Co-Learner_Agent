import type { TeacherContext } from '../agents'
import { buildPlanningBrief, type PlanningBrief } from '../co-learner'
import { dailyPlanCandidates, dailyPlanStepId, dailyPlanStepLimit, dailyPlanStepTitle, dailyPlanStepViews, type DailyPlan, type DailyPlanRecords, type DailyPlanStep, type PlanModule } from '../daily-plan'
import { interviewInProgress } from '../interview'
import { learningPattern, type LearningPattern } from '../learning-pattern'
import type { StudentRecords } from '../learning-pattern/gather'
import type { DailyPlanView } from '../../shared/turn'
import { canTeach, hanoiCalendarDay, noSeenWork, proposingTurnAllowed, studentRecords, teacherContextWithRecords, turnClock, type StudentTurn, type TeachingTurn } from './student-turn'
import { proposePlan } from './teacher-reply'
import { recordPlanningBrief } from './turn-decisions'

// Today's plan (ADR 0028): made once a day in Vietnam, then only read.

type NamedModule = PlanModule & { name: string }

// The course's modules that have content, in course order, under the names the student sees.
function namedModules({ placement: { course } }: StudentTurn): NamedModule[] {
  return course.modules.flatMap((module) => {
    const content = course.studyModules.find(item => item.id === module.id)
    return content ? [{ ...content, name: module.name }] : []
  })
}

function openModules(turn: StudentTurn): NamedModule[] {
  return namedModules(turn).filter(module => turn.standing.unlockedModuleIds.includes(module.id))
}

export function dailyPlanRecords(records: StudentRecords, pattern: LearningPattern): DailyPlanRecords {
  return {
    quizAnswers: records.quizAnswers,
    submissions: records.submissions,
    materialsSeconds: pattern.materialsSeconds,
    weakSpots: pattern.weakSpots,
  }
}

// Today's plan as the student sees it, its items ticked from their records. It never asks a model.
export async function dailyPlanFor(turn: StudentTurn, records: DailyPlanRecords): Promise<DailyPlanView> {
  const { studentId, placement: { course }, standing, environment } = turn
  const store = environment.dailyPlans
  if (!store) return { status: 'unavailable' }
  const day = hanoiCalendarDay(turnClock(environment))
  let plan: DailyPlan | null
  try {
    plan = await store.forDay(studentId, day)
  }
  catch (cause) {
    // The plan is advice: a failed read hides the card and never stops the workspace or a turn.
    console.error('Could not read the Daily plan.', cause)
    return { status: 'unavailable' }
  }
  if (plan) {
    const steps = dailyPlanStepViews(plan.steps, namedModules(turn), records)
    // Nothing left to show, and today's plan cannot be made again.
    return steps.length ? { status: 'ready', day, steps } : { status: 'unavailable' }
  }
  if (await interviewInProgress(environment.interviews, studentId, turnClock(environment))) return { status: 'unavailable' }
  const open = openModules(turn)
  if (dailyPlanCandidates(open, records).length) return { status: 'missing' }
  const unmastered = open.find(module =>
    (standing.masteries.find(item => item.moduleId === module.id)?.mastery ?? 0) < course.masteryThreshold)
  return unmastered ? { status: 'practise', moduleId: unmastered.id, moduleName: unmastered.name } : { status: 'complete' }
}

// Makes and stores today's plan unless there is one, there is nothing to put in it, or an Interview
// is open. The Teacher picks when it can; otherwise the next items in order are taken.
export async function makeDailyPlan(turn: StudentTurn): Promise<void> {
  const { studentId, environment } = turn
  const store = environment.dailyPlans
  const day = hanoiCalendarDay(turnClock(environment))
  if (!store || await store.forDay(studentId, day)) return
  if (await interviewInProgress(environment.interviews, studentId, turnClock(environment))) return
  const records = await studentRecords(turn)
  const candidates = dailyPlanCandidates(openModules(turn), dailyPlanRecords(records, learningPattern(records)))
  if (!candidates.length) return
  // A used-up allowance is not announced: the student still gets a plan.
  const asked = canTeach(turn) && await proposingTurnAllowed(turn) ? await teacherChoice(turn, candidates) : null
  const chosen = asked?.steps ?? []
  await store.add(studentId, {
    day,
    steps: chosen.length ? chosen : candidates.slice(0, dailyPlanStepLimit),
    source: chosen.length ? 'teacher' : 'fallback',
    decisionTurnId: asked?.turnId ?? null,
  })
}

// The Teacher's pick, from the candidates and the Co-learner's Planning brief, in course order.
async function teacherChoice(turn: TeachingTurn, candidates: readonly DailyPlanStep[]): Promise<{ turnId: string, steps: DailyPlanStep[] }> {
  const { context, records } = await teacherContextWithRecords(turn, noSeenWork())
  const turnId = crypto.randomUUID()
  const pattern = context.learning.learningPattern
  const brief = planningBriefFor(turn, records, pattern)
  context.learning.planningBrief = brief
  context.planCandidates = planCandidates(turn, candidates)
  await recordPlanningBrief(turn, turnId, brief, pattern)
  const proposed = await proposePlan(turn, { turnId, context, seen: noSeenWork() }) ?? []
  // Whatever the VerifyShield let through, only candidates are stored, each once.
  const picked = new Map(proposed.map(step => [dailyPlanStepId(step), step]))
  const steps = candidates.flatMap((candidate) => {
    const step = picked.get(dailyPlanStepId(candidate))
    return step ? [{ ...candidate, ...(step.reason ? { reason: { findingId: step.reason.findingId, text: step.reason.text } } : {}) }] : []
  })
  return { turnId, steps: steps.slice(0, dailyPlanStepLimit) }
}

// Each candidate as the Teacher reads it, with the one fact the server can say about it.
function planCandidates(turn: StudentTurn, candidates: readonly DailyPlanStep[]): TeacherContext['planCandidates'] {
  const modules = new Map(openModules(turn).map(module => [module.id, module]))
  return candidates.map(({ moduleId, kind, ref }, index) => {
    const module = modules.get(moduleId)!
    const text = kind === 'review_mistakes'
      ? `${module.name} still has unresolved mistakes.`
      : index === 0 ? 'It is the next unfinished item of the course.' : `It is an unfinished item of ${module.name}.`
    return {
      moduleId,
      moduleName: module.name,
      kind,
      ref,
      title: dailyPlanStepTitle({ kind, ref }, module),
      fact: { id: `item:${dailyPlanStepId({ moduleId, kind, ref })}`, text },
    }
  })
}

// The Planning brief for today: verified records across every unlocked module, as findings the
// plan's steps can give as their reasons.
function planningBriefFor(turn: StudentTurn, records: StudentRecords, pattern: LearningPattern): PlanningBrief {
  const { placement, standing } = turn
  return buildPlanningBrief({
    modules: openModules(turn),
    weakSpots: pattern.weakSpots.map(spot => ({ moduleId: spot.moduleId, targets: spot.targets })),
    quizAnswers: records.quizAnswers,
    masteries: standing.masteries,
    masteryThreshold: placement.course.masteryThreshold,
  })
}
