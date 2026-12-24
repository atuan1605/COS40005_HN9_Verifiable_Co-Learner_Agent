import { apiRoute } from '../../api-route'
import { staffSessionEmail } from '../../auth/staff-session-email'
import { handleKnowledgeTracing } from '../../staff-review'
import { createSupabaseDecisionLogStore } from '../../storage/supabase-decision-log'
import { createSupabaseCourseStore } from '../../storage/supabase-course-store'
import { createSupabaseEvidenceStore } from '../../storage/supabase-evidence-store'
import { createSupabaseStaffAccessLog } from '../../storage/supabase-staff-access-log'
import { createSupabaseStaffReviewStore } from '../../storage/supabase-staff-review-store'

export default apiRoute(async (event, { config, connection }) => handleKnowledgeTracing({
  email: await staffSessionEmail(event),
  adminEmails: config.adminEmails,
  lecturerEmails: config.lecturerEmails,
  studentNumber: String(getQuery(event).studentNumber ?? ''),
  moduleId: String(getQuery(event).moduleId ?? ''),
  store: createSupabaseStaffReviewStore(connection),
  accessLog: createSupabaseStaffAccessLog(connection),
  courses: createSupabaseCourseStore(connection),
  evidence: courseId => createSupabaseEvidenceStore({ ...connection, courseId }),
  decisions: courseId => createSupabaseDecisionLogStore({ ...connection, courseId }),
}))
