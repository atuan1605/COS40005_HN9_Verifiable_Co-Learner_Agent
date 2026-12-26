import { sessionStudentId } from '../../shared/student-id'
import { apiRoute } from '../api-route'
import { staffSessionEmail } from '../auth/staff-session-email'
import { createRequestClient } from '../../shared/supabase-server'
import { handleMyCourses } from '../my-courses/handle-my-courses'
import { createSupabaseConversationStore } from '../storage/supabase-conversation-store'
import { createSupabaseCourseContactStore } from '../storage/supabase-course-contact-store'
import { createSupabaseCourseStore } from '../storage/supabase-course-store'
import { createSupabaseEvidenceStore } from '../storage/supabase-evidence-store'
import { createSupabaseMasteryStore } from '../storage/supabase-mastery-store'
import { createSupabaseUnlockStore } from '../storage/supabase-unlock-store'

export default apiRoute(async (event, { config, connection }) => {
  const [studentId, email] = await Promise.all([sessionStudentId(event), staffSessionEmail(event)])
  const reader = createRequestClient(event, config.public.supabaseUrl, config.public.supabasePublishableKey)
  return handleMyCourses({
    sessionStudentId: studentId,
    email,
    adminEmails: config.adminEmails,
    lecturerEmails: config.lecturerEmails,
    contacts: createSupabaseCourseContactStore(connection),
    courses: createSupabaseCourseStore(connection),
    records(courseId) {
      const course = { ...connection, courseId }
      return {
        conversations: createSupabaseConversationStore({ ...course, reader }),
        mastery: createSupabaseMasteryStore(course),
        unlocks: createSupabaseUnlockStore(course),
        evidence: createSupabaseEvidenceStore(course),
      }
    },
  })
})
