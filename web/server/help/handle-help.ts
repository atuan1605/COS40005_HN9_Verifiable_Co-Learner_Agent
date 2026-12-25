import type { HelpResponse } from '../../shared/help'
import { SignInRequiredError } from '../request-error'
import { staffRole } from '../staff/staff-role'
import type { CourseContactStore } from '../storage/course-contact-store'

// Whom the caller may contact. It takes no course or student from the request: the courses are
// those of the signed session's own enrolments, so another course's lecturer cannot be asked for.
export async function handleHelp(request: {
  sessionStudentId: string | null
  // The confirmed email a staff role is read from; null for one that cannot be confirmed.
  email: string | null
  adminEmails: string
  lecturerEmails: string
  ownerEmail: string
  store: CourseContactStore
}): Promise<HelpResponse> {
  if (!request.sessionStudentId) throw new SignInRequiredError()
  const role = staffRole(request)
  const staff = role.productOwner || role.lecturer
  const courses = staff ? [] : await request.store.forStudent(request.sessionStudentId)
  return {
    staff,
    courses: courses.map(course => ({ ...course, lecturerEmail: course.lecturerEmail?.trim() || null })),
    ownerEmail: request.ownerEmail.trim() || null,
  }
}
