import { z } from 'zod'
import type { EnrollmentResponse } from '../../shared/lecturer'
import { staffRole } from '../staff/staff-role'
import type { EnrollmentStore, StudentAccount } from '../storage/supabase-enrollment-store'
import { LecturerError } from './handle-lecturer'

const email = z.string().trim().toLowerCase().pipe(z.email())
const changeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('find'), courseId: z.string(), email }),
  z.object({ action: z.literal('add'), courseId: z.string(), email }),
  z.object({ action: z.literal('remove'), courseId: z.string(), studentNumber: z.string() }),
])

// The owning lecturer looks a student up by their whole email, adds them to the course, or removes
// them from it. Looking up changes nothing, and the answer is only what the student list shows.
export async function handleEnrollment(request: {
  email: string | null
  lecturerEmails: string
  adminEmails: string
  store: Omit<EnrollmentStore, 'enrolledStudentIds'>
  body: unknown
}): Promise<EnrollmentResponse> {
  const { store, adminEmails, lecturerEmails } = request
  const lecturer = request.email?.trim().toLowerCase()
  if (!lecturer) throw new LecturerError(401, 'Sign in required')
  if (!staffRole({ email: lecturer, adminEmails, lecturerEmails }).lecturer) throw new LecturerError(403, 'Lecturer access required')
  const parsed = changeSchema.safeParse(request.body)
  if (!parsed.success) throw new LecturerError(400, 'Give the student\'s whole email address.')
  const change = parsed.data
  if (!(await store.ownsCourse(lecturer, change.courseId))) throw new LecturerError(404, 'Course not found')

  if (change.action === 'remove') {
    const student = await store.findByNumber(change.studentNumber)
    if (!student || !(await store.isEnrolled(change.courseId, student.id))) {
      throw new LecturerError(404, 'That student is not in this course.')
    }
    await store.unenroll(change.courseId, student.id)
    return present(student, false)
  }

  // Staff accounts have a profile too, but staff are never students.
  const role = staffRole({ email: change.email, adminEmails, lecturerEmails })
  if (role.lecturer || role.productOwner) throw new LecturerError(400, 'That email belongs to a member of staff.')
  const student = await store.findByEmail(change.email)
  if (!student) throw new LecturerError(404, 'No student has an account with that email.')
  if (change.action === 'find') return present(student, await store.isEnrolled(change.courseId, student.id))
  await store.enroll(change.courseId, student.id)
  return present(student, true)
}

function present({ id: _id, ...student }: StudentAccount, enrolled: boolean): EnrollmentResponse {
  return { student: { ...student, enrolled } }
}
