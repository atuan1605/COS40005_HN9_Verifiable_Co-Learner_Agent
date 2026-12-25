import { apiRoute } from '../../api-route'
import { staffSessionEmail } from '../../auth/staff-session-email'
import { handleStaffInterviews, productionInterview } from '../../interview'
import { createSupabaseStaffAccessLog } from '../../storage/supabase-staff-access-log'
import { createSupabaseStaffReviewStore } from '../../storage/supabase-staff-review-store'

export default apiRoute(async (event, context) => {
  const { config, connection } = context
  const { interviews, analysis } = productionInterview(event, context)
  return handleStaffInterviews({
    email: await staffSessionEmail(event),
    adminEmails: config.adminEmails,
    lecturerEmails: config.lecturerEmails,
    studentNumber: String(getQuery(event).studentNumber ?? ''),
    store: createSupabaseStaffReviewStore(connection),
    accessLog: createSupabaseStaffAccessLog(connection),
    // There is one course, the one these stores are for.
    interviews: () => interviews,
    analysis,
  })
})
