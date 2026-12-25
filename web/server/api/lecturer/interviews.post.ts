import { apiRoute } from '../../api-route'
import { staffSessionEmail } from '../../auth/staff-session-email'
import { handleLecturerInterviews } from '../../interview'
import { createSupabaseInterviewStore } from '../../storage/supabase-interview-store'
import { createSupabaseLecturerStore } from '../../storage/supabase-lecturer-store'

export default apiRoute(async (event, { config, connection }) => handleLecturerInterviews({
  email: await staffSessionEmail(event),
  lecturerEmails: config.lecturerEmails,
  lecturers: createSupabaseLecturerStore(connection),
  interviews: courseId => createSupabaseInterviewStore({ ...connection, courseId }),
  change: await readBody(event) ?? null,
}))
