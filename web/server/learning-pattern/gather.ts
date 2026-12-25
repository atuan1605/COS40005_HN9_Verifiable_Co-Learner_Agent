import type { ActivityRecorder, ActivityRow } from '../activity-recorder'
import type { Course } from '../course'
import type { DecisionLogStore } from '../storage/decision-log'
import { readCheckedChat, type MistakeAnalysisStore } from '../storage/mistake-analysis-store'
import type { QuizAnswerStore } from '../storage/quiz-answer-store'
import type { SubmissionStore } from '../storage/submission-store'
import type { EvidenceStore } from '../student-model'
import { learningPattern, type LearningPattern, type LearningPatternRecords } from './index'

// The stores the pattern is read through. One a caller does not have
// contributes nothing.
export interface LearningPatternSources {
  evidence?: EvidenceStore
  submissions?: SubmissionStore
  activity?: ActivityRecorder
  decisions?: DecisionLogStore
  quizAnswers?: QuizAnswerStore
  analysisRuns?: MistakeAnalysisStore
}

// One student's learning pattern in one course, read from the stores. The turn
// and the staff review both use it, so they always show the same pattern.
export async function gatherLearningPattern(
  sources: LearningPatternSources,
  studentId: string,
  course: Pick<Course, 'id' | 'modules' | 'studyModules'>,
  checkedChat = readCheckedChat(sources.analysisRuns, studentId, course.id),
): Promise<LearningPattern> {
  return learningPattern(await gatherLearningRecords(sources, studentId, course, checkedChat))
}

// What one read of a student's records holds: what the pattern reads, and the whole activity log
// for the figures that also count other courses' events.
export interface StudentRecords extends LearningPatternRecords {
  allActivity: readonly ActivityRow[]
}

// The records the pattern reads, for a caller that derives more than the
// pattern from the same read.
export async function gatherLearningRecords(
  sources: LearningPatternSources,
  studentId: string,
  course: Pick<Course, 'id' | 'modules' | 'studyModules'>,
  checkedChat = readCheckedChat(sources.analysisRuns, studentId, course.id),
): Promise<StudentRecords> {
  const [observations, submissions, activity, decisions, quizAnswers, chatMistakes] = await Promise.all([
    sources.evidence?.forStudent(studentId) ?? [],
    sources.submissions?.forStudent(studentId) ?? [],
    sources.activity?.forStudent(studentId) ?? [],
    sources.decisions?.list({ studentId, teachingOnly: true }) ?? [],
    quizAnswersInCourse(studentId, course, sources.quizAnswers),
    checkedChat,
  ])
  return {
    evidence: observations.flatMap(observation =>
      observation.kind === 'submission'
        ? [{ time: observation.time, exerciseId: observation.exerciseId, allPassed: observation.allPassed }]
        : []),
    exercises: course.modules.flatMap(module =>
      module.exerciseIds.map(exerciseId => ({ moduleId: module.id, exerciseId }))),
    submissions: submissions.map(row => ({
      id: row.id,
      time: row.createdAt,
      moduleId: row.moduleId,
      exerciseId: row.exerciseId,
      outcome: row.outcome,
    })),
    quizAnswers,
    chatMistakes,
    // The log also holds other courses' events; only this course's can make or
    // clear its mistakes.
    activity: activity.filter(row => row.courseId === course.id),
    allActivity: activity,
    decisions: decisions.map(({ moduleId, ruledMove }) => ({ moduleId: moduleId ?? null, ruledMove })),
  }
}

// Every quiz answer in the course. A wrong one counts as a mistake on its
// question; a right one clears the earlier wrong ones.
async function quizAnswersInCourse(
  studentId: string,
  course: Pick<Course, 'studyModules'>,
  quizStore: QuizAnswerStore | undefined,
): Promise<LearningPatternRecords['quizAnswers'][number][]> {
  if (!quizStore) return []
  const answers = await Promise.all(course.studyModules.map(async (module) => {
    const rows = await quizStore.forStudentModule(studentId, module.id)
    return rows.map(row => ({
      time: row.time,
      moduleId: module.id,
      questionId: row.questionId,
      correct: row.correct,
      ...(row.retry ? { retry: { time: row.retry.time, correct: row.retry.correct } } : {}),
    }))
  }))
  return answers.flat()
}
