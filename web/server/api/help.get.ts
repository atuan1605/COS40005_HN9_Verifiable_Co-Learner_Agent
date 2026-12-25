import { apiRoute } from '../api-route'
import { sessionStudentId } from '../../shared/student-id'
import { staffSessionEmail } from '../auth/staff-session-email'
import { handleHelp } from '../help/handle-help'
import { createSupabaseCourseContactStore } from '../storage/supabase-course-contact-store'

export default apiRoute(async (event, { config, connection }) => {
  const [studentId, email] = await Promise.all([sessionStudentId(event), staffSessionEmail(event)])
  return handleHelp({
    sessionStudentId: studentId,
    email,
    adminEmails: config.adminEmails,
    lecturerEmails: config.lecturerEmails,
    ownerEmail: config.ownerEmail,
    store: createSupabaseCourseContactStore(connection),
  })
})
