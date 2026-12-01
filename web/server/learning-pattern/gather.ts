import type { ActivityRecorder } from '../activity-recorder'
import type { Course } from '../course'
import type { DecisionLogStore } from '../storage/decision-log'
import { readCheckedChat, type MistakeAnalysisStore } from '../storage/mistake-analysis-store'
import type { QuizAnswerStore } from '../storage/quiz-answer-store'
import type { SubmissionStore } from '../storage/submission-store'
import type { EvidenceStore } from '../student-model'
import { learningPattern, type LearningPattern } from './index'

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
  const [observations, submissions, activity, decisions, quizAnswers, chatMistakes] = await Promise.all([
    sources.evidence?.forStudent(studentId) ?? [],
    sources.submissions?.forStudent(studentId) ?? [],
    sources.activity?.forStudent(studentId) ?? [],
    sources.decisions?.list({ studentId }) ?? [],
    quizAnswersInCourse(studentId, course, sources.quizAnswers),
    checkedChat,
  ])
  return learningPattern({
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
      findings: row.findings,
    })),
    quizAnswers,
    chatMistakes,
    // The log also holds other courses' events; only this course's can make or
    // clear its mistakes.
    activity: activity.filter(row => row.courseId === course.id),
    decisions: decisions.map(({ moduleId, ruledMove }) => ({ moduleId: moduleId ?? null, ruledMove })),
  })
}

// Every quiz answer in the course, with the misconception its choice names, if
// any. A right answer clears an earlier wrong one; a wrong one with no
// misconception named still counts as a mistake on its question.
async function quizAnswersInCourse(
  studentId: string,
  course: Pick<Course, 'studyModules'>,
  quizStore: QuizAnswerStore | undefined,
): Promise<{ time: string, moduleId: string, questionId: string, correct: boolean, misconceptionId: string | null }[]> {
  if (!quizStore) return []
  const answers = await Promise.all(course.studyModules.map(async (module) => {
    const rows = await quizStore.forStudentModule(studentId, module.id)
    return rows.map((row) => {
      const question = module.quiz.find(item => item.id === row.questionId)
      const misconceptionId = question?.misconceptions?.[row.choice as 0 | 1 | 2 | 3] ?? null
      return {
        time: row.time,
        moduleId: module.id,
        questionId: row.questionId,
        correct: row.correct,
        misconceptionId,
      }
    })
  }))
  return answers.flat()
}
