import type { CourseHistoryEntry } from '../../shared/lecturer'
import type { DailyPlan } from '../daily-plan'
import type { LearningPlan } from '../learning-plan'
import type { StoredMastery } from '../student-model'
import type {
  ReviewedStudent,
  ReviewCoLearnerRun,
  ReviewEvent,
  ReviewMessage,
  ReviewMistakeRecord,
  ReviewSubmission,
} from '../../shared/staff-review'

// What the review page reads about one student. Every read here runs with the
// server's secret key, so who may call it is decided before it, in the
// staff-review component, never by this store.

export interface StaffReviewStudent extends ReviewedStudent {
  id: string
}

export interface ReviewConversation {
  moduleId: string
  messages: ReviewMessage[]
}

// A row of `mistake_records` as stored: its reference is still unchecked against what the review may show.
export interface StoredMistakeRecord extends Pick<ReviewMistakeRecord,
  'id' | 'source' | 'moduleId' | 'exerciseId' | 'questionId' | 'errorKind' | 'observation' | 'confidence'> {
  evidenceRef: string
  recordedAt: string
}

// A row of `co_learner_runs` as stored: its reference is still unchecked against what the review may show.
export interface StoredCoLearnerRun extends Omit<ReviewCoLearnerRun, 'moduleName' | 'evidence'> {
  evidenceRef: string
}

// A row of `submissions` as stored: the review names its module and exercise from the course.
export type StoredSubmission = Omit<ReviewSubmission, 'moduleName' | 'exerciseTitle'>

// One change of a course's mastery threshold, as the Course history keeps it.
export interface ThresholdChange {
  time: string
  previousThreshold: number
  masteryThreshold: number
}

export interface StaffReviewStore {
  studentByNumber: (studentNumber: string) => Promise<StaffReviewStudent | null>
  // The course this lecturer owns that the student is enrolled in, or null.
  ownedCourseOf: (lecturerEmail: string, studentId: string) => Promise<string | null>
  // The student's activity in the course, oldest first.
  activity: (studentId: string, courseId: string) => Promise<ReviewEvent[]>
  submissions: (studentId: string, courseId: string) => Promise<StoredSubmission[]>
  // Every message of the student's conversations in the course, or of one module's alone.
  conversations: (studentId: string, courseId: string, moduleId?: string) => Promise<ReviewConversation[]>
  // Whether the student has a conversation in the module. It reads no message.
  hasConversation: (studentId: string, courseId: string, moduleId: string) => Promise<boolean>
  // The student's Daily plans in the course, newest first.
  dailyPlans: (studentId: string, courseId: string) => Promise<DailyPlan[]>
  // Every revision of every module plan made before the Daily plan, oldest first.
  learningPlans: (studentId: string, courseId: string) => Promise<LearningPlan[]>
  // The student's stored mastery rows in the course (ADR 0008). Read only for the owning lecturer (ADR 0013).
  masteries: (studentId: string, courseId: string) => Promise<StoredMastery[]>
  // The course's changes of mastery threshold from the Course history, oldest first. Read for Knowledge Tracing.
  thresholdChanges: (courseId: string) => Promise<ThresholdChange[]>
  // The modules recorded as unlocked for the student in the course (ADR 0005), read with mastery.
  unlocks: (studentId: string, courseId: string) => Promise<string[]>
  // The student's checked Mistake records in the course, newest first (ADR 0014).
  mistakeRecords: (studentId: string, courseId: string) => Promise<StoredMistakeRecord[]>
  // The Co-learner's run log for the student in the course, newest first (ADR 0014).
  coLearnerRuns: (studentId: string, courseId: string) => Promise<StoredCoLearnerRun[]>
}

// A record of the memory store may name its course; one that does not belongs to every course.
type InCourse<T> = T & { courseId?: string }

export interface MemoryStaffReviewData {
  students: readonly StaffReviewStudent[]
  // Lecturer email -> course -> enrolled student ids.
  courses: readonly { id: string, ownerEmail: string, enrolled: readonly string[] }[]
  activity?: Readonly<Record<string, readonly InCourse<ReviewEvent>[]>>
  submissions?: Readonly<Record<string, readonly StoredSubmission[]>>
  learningPlans?: Readonly<Record<string, readonly LearningPlan[]>>
  dailyPlans?: Readonly<Record<string, readonly DailyPlan[]>>
  conversations?: Readonly<Record<string, readonly InCourse<ReviewConversation>[]>>
  masteries?: Readonly<Record<string, readonly StoredMastery[]>>
  unlocks?: Readonly<Record<string, readonly string[]>>
  mistakeRecords?: Readonly<Record<string, readonly InCourse<StoredMistakeRecord>[]>>
  coLearnerRuns?: Readonly<Record<string, readonly StoredCoLearnerRun[]>>
  // Course id -> its Course history, newest first, as the lecturer's page keeps it.
  courseHistory?: Readonly<Record<string, readonly CourseHistoryEntry[]>>
}

export function createMemoryStaffReviewStore(data: MemoryStaffReviewData): StaffReviewStore {
  // The student's records in one course, without the course they name.
  const inCourse = <T>(records: readonly InCourse<T>[] | undefined, courseId: string): T[] =>
    (records ?? []).flatMap(({ courseId: recordCourse, ...record }) =>
      recordCourse === undefined || recordCourse === courseId ? [record as T] : [])
  return {
    async studentByNumber(studentNumber) {
      const student = data.students.find(candidate => candidate.studentNumber === studentNumber)
      return student ? { ...student } : null
    },
    async ownedCourseOf(lecturerEmail, studentId) {
      const course = data.courses.find(candidate => candidate.ownerEmail === lecturerEmail && candidate.enrolled.includes(studentId))
      return course?.id ?? null
    },
    async activity(studentId, courseId) {
      return inCourse(data.activity?.[studentId], courseId).map(event => ({ ...event, payload: { ...event.payload } }))
    },
    async submissions(studentId) {
      return (data.submissions?.[studentId] ?? []).map(submission => ({ ...submission }))
    },
    async dailyPlans(studentId) {
      return structuredClone([...data.dailyPlans?.[studentId] ?? []]).sort((left, right) => right.day.localeCompare(left.day))
    },
    async learningPlans(studentId) {
      return (data.learningPlans?.[studentId] ?? []).map(plan => ({ ...plan, steps: plan.steps.map(step => ({ ...step })) }))
    },
    async masteries(studentId) {
      return (data.masteries?.[studentId] ?? []).map(row => ({ ...row }))
    },
    async thresholdChanges(courseId) {
      return (data.courseHistory?.[courseId] ?? [])
        .flatMap(entry => entry.action === 'mastery_threshold_changed' && entry.previousThreshold !== undefined && entry.masteryThreshold !== undefined
          ? [{ time: entry.time, previousThreshold: entry.previousThreshold, masteryThreshold: entry.masteryThreshold }]
          : [])
        .sort((left, right) => left.time.localeCompare(right.time))
    },
    async unlocks(studentId) {
      return [...(data.unlocks?.[studentId] ?? [])]
    },
    async mistakeRecords(studentId, courseId) {
      return inCourse(data.mistakeRecords?.[studentId], courseId)
        .map(record => ({ ...record }))
        .sort((left, right) => right.recordedAt.localeCompare(left.recordedAt) || right.id.localeCompare(left.id))
    },
    async coLearnerRuns(studentId) {
      return (data.coLearnerRuns?.[studentId] ?? [])
        .map(run => ({ ...run, tokens: { ...run.tokens } }))
        .sort((left, right) => right.startedAt.localeCompare(left.startedAt) || right.turnId.localeCompare(left.turnId))
    },
    async hasConversation(studentId, courseId, moduleId) {
      return inCourse(data.conversations?.[studentId], courseId).some(conversation => conversation.moduleId === moduleId)
    },
    async conversations(studentId, courseId, moduleId) {
      return inCourse(data.conversations?.[studentId], courseId).filter(conversation => moduleId === undefined || conversation.moduleId === moduleId).map(conversation => ({
        moduleId: conversation.moduleId,
        messages: conversation.messages.map(message => ({ ...message })),
      }))
    },
  }
}
