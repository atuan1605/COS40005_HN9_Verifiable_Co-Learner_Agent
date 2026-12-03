import { describe, expect, it } from 'vitest'
import { learningContext, type LearningContextInput } from '../server/co-learner'
import { pythonCourse } from '../server/course'
import { createMemoryEvidenceStore } from '../server/student-model'

const scope = {
  studentId: '6f1b0c1e-1111-4111-8111-111111111111',
  courseId: pythonCourse.id,
  moduleId: pythonCourse.studyModules[0]!.id,
  exercise: pythonCourse.studyModules[0]!.exercises[0]!,
}

describe('the Learning context State version', () => {
  it('is stable for the same records and changes after new evidence or course history', async () => {
    const evidence = createMemoryEvidenceStore()
    const input: LearningContextInput = { course: pythonCourse, sources: { evidence }, courseHistoryId: 12 }
    const before = await learningContext(scope, input)
    expect(before.stateVersion).toMatch(/^[0-9a-f]{64}$/)
    expect((await learningContext(scope, input)).stateVersion).toBe(before.stateVersion)
    await evidence.append({
      studentId: scope.studentId, moduleId: scope.moduleId, exerciseId: scope.exercise.id,
      testsPassed: 1, testsTotal: 3,
    })
    const after = await learningContext(scope, input)
    expect(after.stateVersion).not.toBe(before.stateVersion)
    expect((await learningContext(scope, { ...input, courseHistoryId: 13 })).stateVersion).not.toBe(after.stateVersion)
    expect((await learningContext(scope, { ...input, course: { ...pythonCourse, masteryThreshold: 0.8 } })).stateVersion).not.toBe(after.stateVersion)
    expect(after.contractVersion).toBe(1)
  })

  it('binds source reads to the server student and course and canonicalizes metadata keys', async () => {
    const reads: string[][] = []
    const metadata = { evidence: { count: '2', newest: '7' }, courseHistoryId: '12' }
    const input: LearningContextInput = {
      course: pythonCourse,
      sources: { stateVersions: { async read(studentId, courseId) { reads.push([studentId, courseId]); return metadata } } },
    }
    const first = await learningContext(scope, input)
    metadata.evidence = { newest: '7', count: '2' }
    expect((await learningContext(scope, input)).stateVersion).toBe(first.stateVersion)
    expect(reads).toEqual([[scope.studentId, scope.courseId], [scope.studentId, scope.courseId]])
    const another = await learningContext({ ...scope, studentId: 'another-student' }, input)
    expect(another.stateVersion).not.toBe(first.stateVersion)
  })

  it('rejects a failed metadata read rather than claiming the previous state was read', async () => {
    await expect(learningContext(scope, {
      course: pythonCourse,
      sources: { stateVersions: { async read() { throw new Error('Source read failed') } } },
    })).rejects.toThrow('Source read failed')
  })
})
