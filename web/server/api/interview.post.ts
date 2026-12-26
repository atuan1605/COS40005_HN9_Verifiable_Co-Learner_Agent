import { sessionStudentId } from '../../shared/student-id'
import { apiRoute } from '../api-route'
import { defaultCourseId } from '../course'
import { handleStudentInterview, productionInterview } from '../interview'
import { NotEnrolledError } from '../request-error'
import { createSupabaseEnrollmentStore } from '../storage/supabase-enrollment-store'

export default apiRoute(async (event, context) => {
  const studentId = await sessionStudentId(event)
  if (studentId && !(await createSupabaseEnrollmentStore(context.connection).isEnrolled(defaultCourseId, studentId))) throw new NotEnrolledError()
  const { interviews, ask, analysis } = productionInterview(event, context)
  return handleStudentInterview({
    sessionStudentId: studentId,
    body: await readBody(event),
    interviews,
    ask,
    analysis,
  })
})
