import type { Campus } from '../../shared/campus'

export interface AdminStudent {
  id: string
  displayName: string
  studentNumber: string
  email: string
  campus: Campus | null
}

export interface StudentNumberChange {
  studentId: string
  studentNumber: string
  actorEmail: string
}

export interface RecordedStudentNumberChange {
  studentId: string
  oldNumber: string
  newNumber: string
  actorEmail: string
}

export interface CampusChange {
  studentId: string
  campus: Campus
  actorEmail: string
}

export interface RecordedCampusChange {
  studentId: string
  oldCampus: Campus | null
  newCampus: Campus
  actorEmail: string
}

export type CampusChangeResult = 'changed' | 'unchanged' | 'not-found'

export type StudentNumberChangeResult = 'changed' | 'unchanged' | 'not-found' | 'duplicate' | 'used'

export type DeleteStudentResult = 'deleted' | 'not-found'

export interface StudentDirectoryStore {
  list: () => Promise<AdminStudent[]>
  // The Student number of each student still in the directory; a deleted student is left out.
  numbersOf: (studentIds: readonly string[]) => Promise<Map<string, string>>
  // The account ID of the student with this Student number, or null when nobody has it.
  idOfNumber: (studentNumber: string) => Promise<string | null>
  changeNumber: (change: StudentNumberChange) => Promise<StudentNumberChangeResult>
  changeCampus: (change: CampusChange) => Promise<CampusChangeResult>
  // Removes the student and every record of theirs. No other student's record is touched.
  deleteStudent: (studentId: string) => Promise<DeleteStudentResult>
}

export function createMemoryStudentDirectoryStore(
  students: readonly AdminStudent[],
): StudentDirectoryStore & { changes: RecordedStudentNumberChange[], campusChanges: RecordedCampusChange[], deleted: string[] } {
  const stored = students.map(student => ({ ...student }))
  const changes: RecordedStudentNumberChange[] = []
  const campusChanges: RecordedCampusChange[] = []
  const deleted: string[] = []

  return {
    changes,
    deleted,
    campusChanges,
    async list() {
      return stored
        .map(student => ({ ...student }))
        .sort((left, right) => left.studentNumber.localeCompare(right.studentNumber))
    },
    async numbersOf(studentIds) {
      return new Map(stored
        .filter(student => studentIds.includes(student.id))
        .map(student => [student.id, student.studentNumber]))
    },
    async idOfNumber(studentNumber) {
      return stored.find(student => student.studentNumber === studentNumber)?.id ?? null
    },
    async deleteStudent(studentId) {
      const index = stored.findIndex(candidate => candidate.id === studentId)
      if (index === -1) return 'not-found'
      stored.splice(index, 1)
      deleted.push(studentId)
      return 'deleted'
    },
    async changeCampus({ studentId, campus, actorEmail }) {
      const student = stored.find(candidate => candidate.id === studentId)
      if (!student) return 'not-found'
      if (student.campus === campus) return 'unchanged'
      campusChanges.push({ studentId, oldCampus: student.campus, newCampus: campus, actorEmail })
      student.campus = campus
      return 'changed'
    },
    async changeNumber({ studentId, studentNumber, actorEmail }: StudentNumberChange): Promise<StudentNumberChangeResult> {
      const student = stored.find(candidate => candidate.id === studentId)
      if (!student) return 'not-found'
      if (student.studentNumber === studentNumber) return 'unchanged'
      if (changes.some(change => (change.oldNumber === studentNumber || change.newNumber === studentNumber)
        && change.studentId !== studentId)) {
        return 'used'
      }
      if (stored.some(candidate => candidate.id !== studentId && candidate.studentNumber === studentNumber)) {
        return 'duplicate'
      }
      changes.push({ studentId, oldNumber: student.studentNumber, newNumber: studentNumber, actorEmail })
      student.studentNumber = studentNumber
      return 'changed'
    },
  }
}
