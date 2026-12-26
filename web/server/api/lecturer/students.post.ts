import { apiRoute } from '../../api-route'
import { staffSessionEmail } from '../../auth/staff-session-email'
import { handleEnrollment } from '../../lecturer/handle-enrollment'
import { createSupabaseEnrollmentStore } from '../../storage/supabase-enrollment-store'

export default apiRoute(async (event, { config, connection }) => {
  return handleEnrollment({
    email: await staffSessionEmail(event),
    lecturerEmails: config.lecturerEmails,
    adminEmails: config.adminEmails,
    store: createSupabaseEnrollmentStore(connection),
    body: await readBody(event),
  })
})
