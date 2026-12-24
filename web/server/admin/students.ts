import type { AdminStudents } from '../../shared/admin'
import { campusRule, isCampus } from '../../shared/campus'
import { isStudentNumber, studentNumberRule } from '../../shared/student-number'
import type { StudentDirectoryStore } from '../storage/student-directory'
import { AdminNotFoundError, AdminRequestError, requestFields, requireProductOwner, type AdministratorCaller } from './administrator'

export interface StudentsRequest extends AdministratorCaller {
  students: StudentDirectoryStore
  body: unknown
}

// The student directory: a corrected Student number or campus is recorded with who changed it, and
// a deleted student is gone. Answers with every student as they now stand, and never with their
// mastery or progress, which only a lecturer sees (ADR 0013).
export async function handleStudents(request: StudentsRequest): Promise<AdminStudents> {
  const actorEmail = requireProductOwner(request)
  const { students } = request
  const fields = requestFields(request.body)
  if (fields.event === 'studentNumber') {
    const studentId = studentOf(fields)
    const result = await students.changeNumber({ studentId, studentNumber: studentNumberOf(fields), actorEmail })
    if (result === 'not-found') throw new AdminNotFoundError()
    if (result === 'duplicate') throw new AdminRequestError('Another student already has that student number.')
    if (result === 'used') throw new AdminRequestError('That student number has been used before and cannot be given out again.')
  }
  if (fields.event === 'campus') {
    const studentId = studentOf(fields)
    if (!isCampus(fields.campus)) throw new AdminRequestError(campusRule)
    if (await students.changeCampus({ studentId, campus: fields.campus, actorEmail }) === 'not-found') throw new AdminNotFoundError()
  }
  if (fields.event === 'deleteStudent' && await students.deleteStudent(studentOf(fields)) === 'not-found') throw new AdminNotFoundError()
  return { students: await students.list() }
}

function studentOf({ studentId }: Record<string, unknown>): string {
  if (typeof studentId !== 'string' || studentId.trim() === '') throw new AdminRequestError('The student is missing.')
  return studentId.trim()
}

// The administrator may correct a number to SWB followed by at least four
// digits. Whether the number is free is the store's decision.
function studentNumberOf({ studentNumber }: Record<string, unknown>): string {
  if (typeof studentNumber !== 'string') throw new AdminRequestError('The student number is missing.')
  if (!isStudentNumber(studentNumber.trim())) throw new AdminRequestError(studentNumberRule)
  return studentNumber.trim()
}
