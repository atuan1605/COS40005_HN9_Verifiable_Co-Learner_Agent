import { apiRoute } from '../../api-route'
import { staffSessionEmail } from '../../auth/staff-session-email'
import { handleStaffConversation } from '../../staff-review'
import { createSupabaseCourseStore } from '../../storage/supabase-course-store'
import { createSupabaseStaffAccessLog } from '../../storage/supabase-staff-access-log'
import { createSupabaseStaffReviewStore } from '../../storage/supabase-staff-review-store'

export default apiRoute(async (event, { config, connection }) => handleStaffConversation({
  email: await staffSessionEmail(event),
  adminEmails: config.adminEmails,
  lecturerEmails: config.lecturerEmails,
  studentNumber: String(getQuery(event).studentNumber ?? ''),
  moduleId: String(getQuery(event).moduleId ?? ''),
  store: createSupabaseStaffReviewStore(connection),
  accessLog: createSupabaseStaffAccessLog(connection),
  courses: createSupabaseCourseStore(connection),
}))
