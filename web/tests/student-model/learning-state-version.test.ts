import { describe, expect, it } from 'vitest'
import { learningContext, type LearningContextInput } from '../../server/co-learner'
import { pythonCourse } from '../../server/course'
import { createMemoryEvidenceStore } from '../../server/student-model'

const scope = {
  studentId: '6f1b0c1e-1111-4111-8111-111111111111',
  courseId: pythonCourse.id,
  moduleId: pythonCourse.studyModules[0]!.id,
  exercise: pythonCourse.studyModules[0]!.exercises[0]!,
}

describe('the Learning context State version', () => {
  it('is stable for the same records and changes after new evidence or course history', async () => {
    const evidence = createMemoryEvidenceStore()
    const input: LearningContextInput = {
      course: pythonCourse,
      sources: { evidence, stateVersions: { read: studentId => evidence.forStudent(studentId) } },
      courseHistoryId: 12,
    }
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
    expect(after.contractVersion).toBe(2)
  })

  it('binds source reads to the server student and course and canonicalizes metadata keys', async () => {
    const reads: string[][] = []
    const metadata = { evidence: { count: '2', newest: '7' }, courseHistoryId: '12' }
    const input: LearningContextInput = {
      course: pythonCourse,
      sources: { stateVersions: { async read(studentId, courseId) { reads.push([studentId, courseId]); return structuredClone(metadata) } } },
    }
    const first = await learningContext(scope, input)
    metadata.evidence = { newest: '7', count: '2' }
    expect((await learningContext(scope, input)).stateVersion).toBe(first.stateVersion)
    expect(reads).toEqual(Array.from({ length: 4 }, () => [scope.studentId, scope.courseId]))
    const another = await learningContext({ ...scope, studentId: 'another-student' }, input)
    expect(another.stateVersion).not.toBe(first.stateVersion)
  })

  it('rejects a failed metadata read rather than claiming the previous state was read', async () => {
    await expect(learningContext(scope, {
      course: pythonCourse,
      sources: { stateVersions: { async read() { throw new Error('Source read failed') } } },
    })).rejects.toThrow('Source read failed')
  })

  it('versions all sources in memory, including blocked and timed-out runs with no checked observations', async () => {
    const records: Record<string, unknown[]> = {
      evidence: [], submissions: [], quizAnswers: [], quizRetries: [], activity: [],
      decisions: [], coLearnerRuns: [], mistakeRecords: [], courseHistory: [],
    }
    const input: LearningContextInput = {
      course: pythonCourse,
      sources: { stateVersions: { async read() { return structuredClone(records) } } },
    }
    let previous = (await learningContext(scope, input)).stateVersion
    for (const source of Object.keys(records)) {
      records[source]!.push({ id: `${source}:1` })
      const next = (await learningContext(scope, input)).stateVersion
      expect(next, source).not.toBe(previous)
      expect((await learningContext(scope, input)).stateVersion).toBe(next)
      previous = next
    }
    for (const outcome of ['blocked', 'timeout']) {
      records.coLearnerRuns!.push({ id: outcome, outcome, checkedAnalysis: null })
      const next = (await learningContext(scope, input)).stateVersion
      expect(next, outcome).not.toBe(previous)
      previous = next
    }
  })

  it('retries a concurrent append so the version and records describe the same read', async () => {
    const evidence = createMemoryEvidenceStore()
    let reads = 0
    const context = await learningContext(scope, {
      course: pythonCourse,
      sources: {
        evidence,
        stateVersions: {
          async read() {
            if (++reads === 2) {
              await evidence.append({ studentId: scope.studentId, moduleId: scope.moduleId, exerciseId: scope.exercise.id, testsPassed: 0, testsTotal: 1 })
            }
            return evidence.forStudent(scope.studentId)
          },
        },
      },
    })
    expect(reads).toBe(4)
    const current = await learningContext(scope, {
      course: pythonCourse,
      sources: { evidence, stateVersions: { read: studentId => evidence.forStudent(studentId) } },
    })
    expect(context).toEqual(current)
    expect(context.learningPattern).not.toEqual((await learningContext(scope, { course: pythonCourse, sources: {} })).learningPattern)
  })

  it('refuses an unstable read and leaves the optional version absent for legacy callers', async () => {
    let counter = 0
    await expect(learningContext(scope, {
      course: pythonCourse,
      sources: { stateVersions: { async read() { return { newest: ++counter } } } },
    })).rejects.toThrow('Learning state changed during the read')
    expect((await learningContext(scope, { course: pythonCourse, sources: {} })).stateVersion).toBeUndefined()
  })
})
