import { apiRoute } from '../../api-route'
import { staffSessionEmail } from '../../auth/staff-session-email'
import { handleLecturerInterviews, productionInterview } from '../../interview'
import { createSupabaseLecturerStore } from '../../storage/supabase-lecturer-store'

export default apiRoute(async (event, context) => {
  const { config, connection } = context
  const { interviews, analysis } = productionInterview(event, context)
  return handleLecturerInterviews({
    email: await staffSessionEmail(event),
    lecturerEmails: config.lecturerEmails,
    lecturers: createSupabaseLecturerStore(connection),
    // There is one course, the one these stores are for.
    interviews: () => interviews,
    analysis,
    change: await readBody(event) ?? null,
  })
})
