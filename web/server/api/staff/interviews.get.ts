import { apiRoute } from '../../api-route'
import { staffSessionEmail } from '../../auth/staff-session-email'
import { handleStaffInterviews } from '../../interview'
import { createSupabaseInterviewStore } from '../../storage/supabase-interview-store'
import { createSupabaseStaffAccessLog } from '../../storage/supabase-staff-access-log'
import { createSupabaseStaffReviewStore } from '../../storage/supabase-staff-review-store'

export default apiRoute(async (event, { config, connection }) => handleStaffInterviews({
  email: await staffSessionEmail(event),
  adminEmails: config.adminEmails,
  lecturerEmails: config.lecturerEmails,
  studentNumber: String(getQuery(event).studentNumber ?? ''),
  store: createSupabaseStaffReviewStore(connection),
  accessLog: createSupabaseStaffAccessLog(connection),
  interviews: courseId => createSupabaseInterviewStore({ ...connection, courseId }),
}))
