import type { MistakeTarget } from '../../shared/learning-pattern'
import type { ReviewLearningPattern, ReviewNamedTarget, ReviewSubmission } from '../../shared/staff-review'
import { canonicalModuleId, moduleName, type Course } from '../course'
import type { LearningPattern } from '../learning-pattern'
import type { StoredSubmission } from '../storage/staff-review-store'

// The learning pattern with every module, exercise and quiz question named from the course the
// student is enrolled in. The ids stay for linking; a name falls back to its id when the course
// no longer has the module, exercise or question.
export function namedLearningPattern(pattern: LearningPattern, course: Course): ReviewLearningPattern {
  const named = <T extends { moduleId: string }>(item: T) => ({ ...item, moduleName: moduleName(course, item.moduleId) })
  return {
    weakSpots: pattern.weakSpots.map(spot => ({
      ...named(spot),
      targets: spot.targets.map(target => namedTarget(course, spot.moduleId, target)),
    })),
    recurringErrors: pattern.recurringErrors,
    exerciseAttempts: pattern.exerciseAttempts.map(item => ({ ...item, title: exerciseTitle(course, item.exerciseId) })),
    hintRungs: pattern.hintRungs.map(named),
    materialsSeconds: pattern.materialsSeconds.map(named),
  }
}

// A stored submission with its module's name and its exercise's title.
export function namedSubmission(submission: StoredSubmission, course: Course): ReviewSubmission {
  return {
    ...submission,
    moduleName: moduleName(course, submission.moduleId),
    exerciseTitle: exerciseTitle(course, submission.exerciseId),
  }
}

function namedTarget(course: Course, moduleId: string, target: MistakeTarget): ReviewNamedTarget {
  if (target.kind === 'exercise') return { ...target, title: exerciseTitle(course, target.id) }
  const quiz = course.studyModules.find(module => module.id === canonicalModuleId(moduleId))?.quiz ?? []
  const place = quiz.findIndex(question => question.id === target.id)
  return { ...target, title: place === -1 ? target.id : `Quiz question ${place + 1}` }
}

function exerciseTitle(course: Course, exerciseId: string): string {
  for (const module of course.studyModules) {
    const exercise = module.exercises.find(candidate => candidate.id === exerciseId)
    if (exercise) return exercise.title
  }
  return exerciseId
}
