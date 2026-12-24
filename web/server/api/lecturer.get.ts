import { apiRoute } from '../api-route'
import { staffSessionEmail } from '../auth/staff-session-email'
import { handleLecturer } from '../lecturer/handle-lecturer'
import { createSupabaseCourseStore } from '../storage/supabase-course-store'
import { createSupabaseEvidenceStore } from '../storage/supabase-evidence-store'
import { createSupabaseLecturerStore } from '../storage/supabase-lecturer-store'

export default apiRoute(async (event, { config, connection }) => {
  return handleLecturer({
    email: await staffSessionEmail(event),
    lecturerEmails: config.lecturerEmails,
    courses: createSupabaseCourseStore(connection),
    evidence: courseId => createSupabaseEvidenceStore({ ...connection, courseId }),
    campus: String(getQuery(event).campus ?? ''),
    store: {
      forLecturer(email) {
        return createSupabaseLecturerStore(connection).forLecturer(email)
      },
      async setThreshold() {
        throw new Error('Use POST to change the threshold')
      },
    },
  })
})
