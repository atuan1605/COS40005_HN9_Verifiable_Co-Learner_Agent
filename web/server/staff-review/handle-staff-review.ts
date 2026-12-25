import { courseProgress } from '../../shared/course-progress'
import type { ReviewDailyPlan, ReviewEvent, ReviewMastery, ReviewPlan, StaffReview } from '../../shared/staff-review'
import { moduleStandings, needsEvidence, type TimedObservation } from '../student-model'
import type { StaffAccessLog } from '../storage/staff-access-log'
import type { StaffReviewStore } from '../storage/staff-review-store'
import { moduleName, type Course } from '../course'
import { checkInReport } from '../co-learner'
import { dailyPlanStepDone, dailyPlanStepTitle, type DailyPlan, type DailyPlanRecords } from '../daily-plan'
import { learningPattern } from '../learning-pattern'
import { gatherLearningRecords, type LearningPatternSources } from '../learning-pattern/gather'
import { planStepTitle, type LearningPlan } from '../learning-plan'
import type { CourseStore } from '../storage/course-store'
import { conversationSummaries } from './conversation-summaries'
import { reviewAccess, type ReviewAccessRequest } from './review-access'
import { reviewCoLearnerRuns } from './review-co-learner-runs'
import { linkedEventIds, reviewMistakes } from './review-mistakes'
import { namedLearningPattern, namedSubmission } from './review-names'
import { reviewSignals } from './review-signals'

// The most recent activity the page lists. The signals are worked out from all of it.
export const latestActivityShown = 100

export interface StaffReviewRequest extends ReviewAccessRequest {
  accessLog: StaffAccessLog
  courses: CourseStore
  // The stores the learning pattern is read through, scoped to the course being reviewed.
  patternSources: (courseId: string) => LearningPatternSources
}

// One student's records for a member of staff, under the rule of `reviewAccess`. The opening is
// written to the staff access log before any record is read, so a record is never handed over unlogged.
export async function handleStaffReview(request: StaffReviewRequest): Promise<StaffReview> {
  const { email, student, actorRole, courseId, ownsCourse } = await reviewAccess(request)

  // Only lecturers are logged; the owner's own visits are not tracked.
  if (actorRole === 'lecturer') await request.accessLog.record({ actorEmail: email, actorRole, studentId: student.id, courseId, opened: 'student_review' })

  const course = await request.courses.course(courseId)
  const [events, submissions, conversations, plans, dailyPlans, records, storedMistakes, storedRuns] = await Promise.all([
    request.store.activity(student.id, courseId),
    request.store.submissions(student.id, courseId),
    request.store.conversations(student.id, courseId),
    request.store.learningPlans(student.id, courseId),
    request.store.dailyPlans(student.id, courseId),
    gatherLearningRecords(request.patternSources(courseId), student.id, course),
    request.store.mistakeRecords(student.id, courseId),
    request.store.coLearnerRuns(student.id, courseId),
  ])
  const pattern = learningPattern(records)
  const signals = reviewSignals(events)
  const work = { submissions, events, conversations }
  const mistakeRecords = reviewMistakes(storedMistakes, work, course)
  const coLearnerRuns = reviewCoLearnerRuns(storedRuns, work, course)
  // Mastery is read for the owning lecturer only; an administrator who does not own the course never sees it (ADR 0013).
  const mastery = ownsCourse
    ? { mastery: await reviewMastery(request, student.id, courseId, course) }
    : {}
  return {
    student: { displayName: student.displayName, studentNumber: student.studentNumber, campus: student.campus, email: student.email },
    courseId,
    activity: listedActivity(events, [...signals.flatMap(signal => signal.eventIds), ...linkedEventIds([...mistakeRecords, ...coLearnerRuns])]),
    submissions: submissions.map(submission => namedSubmission(submission, course)),
    conversations: conversationSummaries(conversations, course),
    signals,
    plans: reviewPlans(plans, course),
    dailyPlans: reviewDailyPlans(dailyPlans, course, {
      quizAnswers: records.quizAnswers,
      submissions: records.submissions,
      materialsSeconds: pattern.materialsSeconds,
      weakSpots: pattern.weakSpots,
    }),
    learningPattern: namedLearningPattern(pattern, course),
    checkIns: checkInReport(events),
    mistakeRecords,
    coLearnerRuns,
    ...mastery,
  }
}

// The student's Course progress, and each module of the course with its stored mastery and the state the
// student's roadmap shows it in. Missing rows are rebuilt from evidence and recorded unlocks count, so the numbers match the roadmap.
async function reviewMastery(request: StaffReviewRequest, studentId: string, courseId: string, course: Course): Promise<ReviewMastery> {
  const [stored, recordedUnlocks] = await Promise.all([
    request.store.masteries(studentId, courseId),
    request.store.unlocks(studentId, courseId),
  ])
  const evidence: TimedObservation[] = needsEvidence(course, stored)
    ? await request.patternSources(courseId).evidence?.forStudent(studentId) ?? []
    : []
  const standings = moduleStandings(course, { stored, evidence, recordedUnlocks })
  return {
    progress: courseProgress(standings),
    modules: course.modules.map((module, index) => ({
      moduleId: module.id,
      name: module.name,
      mastery: standings[index]!.mastery,
      state: standings[index]!.state,
    })),
  }
}

// Each day's plan, named, with what the student's records show done now. A step the course no
// longer has is kept, by its kind and ref.
function reviewDailyPlans(plans: readonly DailyPlan[], course: Course, records: DailyPlanRecords): ReviewDailyPlan[] {
  return plans.map(plan => ({
    day: plan.day,
    source: plan.source,
    time: plan.createdAt,
    steps: plan.steps.map((step) => {
      const module = course.studyModules.find(candidate => candidate.id === step.moduleId)
      return {
        kind: step.kind,
        title: (module ? dailyPlanStepTitle(step, module) : '') || (step.ref === '' ? step.kind : `${step.kind} ${step.ref}`),
        moduleName: moduleName(course, step.moduleId),
        done: dailyPlanStepDone(step, records),
        reason: step.reason?.text ?? null,
      }
    }),
  }))
}

// The module plans by module, named, every revision of each, oldest first, with each step in words.
function reviewPlans(revisions: readonly LearningPlan[], course: Course): ReviewPlan[] {
  const byModule = new Map<string, ReviewPlan>()
  for (const plan of [...revisions].sort((left, right) => left.revision - right.revision)) {
    const module = course.studyModules.find(candidate => candidate.id === plan.moduleId)
    const entry = byModule.get(plan.moduleId) ?? {
      moduleId: plan.moduleId,
      moduleName: moduleName(course, plan.moduleId),
      revisions: [],
    }
    entry.revisions.push({
      revision: plan.revision,
      steps: plan.steps.map(step => ({
        kind: step.kind,
        title: (module ? planStepTitle(step, module) : '') || (step.ref === '' ? step.kind : `${step.kind} ${step.ref}`),
      })),
      currentStep: plan.currentStep,
      agreedAt: plan.agreedAt,
      time: plan.createdAt,
      trigger: plan.trigger,
    })
    byModule.set(plan.moduleId, entry)
  }
  return [...byModule.values()].sort((left, right) => left.moduleId < right.moduleId ? -1 : 1)
}

// The latest events, newest first, and any older event a signal links to, so each link lands somewhere.
function listedActivity(events: readonly ReviewEvent[], linked: readonly number[]): ReviewEvent[] {
  const newestFirst = [...events].sort((left, right) => right.id - left.id)
  const latest = new Set(newestFirst.slice(0, latestActivityShown).map(event => event.id))
  const wanted = new Set(linked)
  return newestFirst.filter(event => latest.has(event.id) || wanted.has(event.id))
}
