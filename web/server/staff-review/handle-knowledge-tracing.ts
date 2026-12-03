import type { KnowledgeTrace, KnowledgeTraceStep } from '../../shared/staff-review'
import { masteryParametersFor, traceMastery, type EvidenceStore, type TimedObservation } from '../student-model'
import type { StaffAccessLog } from '../storage/staff-access-log'
import type { CourseStore } from '../storage/course-store'
import type { ThresholdChange } from '../storage/staff-review-store'
import type { DecisionLogStore } from '../storage/decision-log'
import { moduleName } from '../course'
import { reviewAccess, StaffReviewError, type ReviewAccessRequest } from './review-access'
import { traceActivity } from './trace-activity'

export interface KnowledgeTracingRequest extends ReviewAccessRequest {
  moduleId: string
  accessLog: StaffAccessLog
  courses: CourseStore
  // The evidence ledger, scoped to the course being traced.
  evidence: (courseId: string) => EvidenceStore
  // The Decision log, scoped to the course being traced; read for the hint rungs between steps.
  decisions: (courseId: string) => DecisionLogStore
}

// One module's Knowledge Tracing for the course's lecturer: the student's evidence replayed through the
// BKT estimate under today's mastery rules, one step per item, oldest first. Only the lecturer who owns
// the student's course may open it, never an administrator who does not (ADR 0013). The opening is
// written to the staff access log, with the module, before any record is read. Nothing else is written.
// Between the steps sits the student's activity in the module, from records already kept; a message
// is only counted, never copied.
export async function handleKnowledgeTracing(request: KnowledgeTracingRequest): Promise<KnowledgeTrace> {
  const { email, student, actorRole, courseId, ownsCourse } = await reviewAccess(request)
  if (!ownsCourse) throw new StaffReviewError(403, 'Only the course\'s lecturer sees Knowledge Tracing')
  const moduleId = request.moduleId.trim()
  if (moduleId === '') throw new StaffReviewError(404, 'Module not found')

  await request.accessLog.record({ actorEmail: email, actorRole, studentId: student.id, courseId, opened: 'knowledge_tracing', moduleId })

  const [course, evidence, thresholdChanges, events, decisions, mistakes, conversations] = await Promise.all([
    request.courses.course(courseId),
    request.evidence(courseId).forStudent(student.id),
    request.store.thresholdChanges(courseId),
    request.store.activity(student.id, courseId),
    request.decisions(courseId).list({ studentId: student.id }),
    request.store.mistakeRecords(student.id, courseId),
    request.store.conversations(student.id, courseId, moduleId),
  ])
  const moduleEvidence = evidence.filter(observation => observation.moduleId === moduleId)
  // A published spec may drop a module the student already has evidence in; it is still traced.
  if (!course.modules.some(module => module.id === moduleId) && moduleEvidence.length === 0) {
    throw new StaffReviewError(404, 'Module not found')
  }

  const parameters = masteryParametersFor(course.masteryThreshold)
  const [trace] = traceMastery<TimedObservation>(moduleEvidence, [moduleId], parameters)
  const exerciseIds = course.modules.find(module => module.id === moduleId)?.exerciseIds ?? []
  const activity = traceActivity(
    { events, decisions: decisions.filter(decision => decision.studentId === student.id), mistakes, conversations },
    { id: moduleId, exerciseIds },
    trace!.steps.map(step => step.observation.time),
  )
  return {
    student: { displayName: student.displayName, studentNumber: student.studentNumber, campus: student.campus, email: student.email },
    moduleId,
    moduleName: moduleName(course, moduleId),
    threshold: course.masteryThreshold,
    prior: trace!.prior,
    steps: trace!.steps.map((step, index): KnowledgeTraceStep => ({
      evidence: step.observation.kind === 'submission'
        ? { kind: 'submission', exerciseId: step.observation.exerciseId, passed: step.observation.allPassed }
        : { kind: 'quiz_answer', questionId: step.observation.questionId, passed: step.observation.allPassed },
      time: step.observation.time,
      before: step.before,
      after: step.after,
      tag: step.tag,
      reason: step.reason,
      firstMastered: step.firstMastered,
      thresholdChanged: thresholdAt(step.observation.time, thresholdChanges, course.masteryThreshold) !== course.masteryThreshold,
      activity: activity[index]!,
    })),
    trailingActivity: activity.at(-1)!,
  }
}

// The threshold in force at a time: the value the first later change replaced, or today's if none came after.
function thresholdAt(time: string, changes: readonly ThresholdChange[], today: number): number {
  const at = Date.parse(time)
  return changes.find(change => Date.parse(change.time) > at)?.previousThreshold ?? today
}
