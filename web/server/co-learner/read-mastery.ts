import { roadmapForStanding, type Course } from '../course'
import type { CourseStanding } from '../student-model'
import type { ModuleState } from '../../shared/turn'
import type { CoLearnerScope } from './scope'

// The snapshot already read by the evidence-only student model for this turn.
// Its owner and course are server-bound, just as the scope is.
export interface MasteryReadInput {
  studentId: string
  course: Course
  standing: CourseStanding
}

export interface MasteryRead {
  modules: readonly { id: string, name: string, state: ModuleState, mastery: number }[]
  masteryThreshold: number
  maximum: 1
}

export async function readMastery(scope: CoLearnerScope, input: MasteryReadInput): Promise<MasteryRead> {
  if (scope.studentId !== input.studentId || scope.courseId !== input.course.id) {
    throw new Error('The mastery snapshot does not belong to this turn.')
  }
  return {
    modules: roadmapForStanding(input.course, input.standing)
      .map(({ id, name, state, mastery }) => ({ id, name, state, mastery })),
    masteryThreshold: input.course.masteryThreshold,
    maximum: 1,
  }
}
