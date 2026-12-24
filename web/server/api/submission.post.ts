import { sessionStudentId } from '../../shared/student-id'
import { apiRoute } from '../api-route'
import { defaultCourseId } from '../course'
import { SignInRequiredError } from '../request-error'
import { createSupabaseSubmissionStore } from '../storage/supabase-submission-store'

export default apiRoute(async (event, { connection }) => {
  const studentId = await sessionStudentId(event)
  if (!studentId) throw new SignInRequiredError()

  const store = createSupabaseSubmissionStore({ ...connection, courseId: defaultCourseId })
  const body = await readBody(event)
  const id = typeof body === 'object' && body !== null && 'id' in body && typeof body.id === 'string'
    ? body.id
    : null
  if (!id) return { submissions: await store.forStudent(studentId) }
  return { submission: await store.read(studentId, id) }
})
