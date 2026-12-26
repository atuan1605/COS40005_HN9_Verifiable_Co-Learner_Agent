import { apiRoute } from '../api-route'
import { sessionEmail, sessionStudentId } from '../../shared/student-id'
import { createSupabaseActivityLog } from '../storage/supabase-activity-log'
import { createSupabaseCourseStore } from '../storage/supabase-course-store'
import { createSupabaseMindmapStore } from '../storage/supabase-mindmap-store'
import { createSupabaseProfileStore } from '../storage/supabase-profile-store'
import { createSupabaseStudentFileStore } from '../storage/supabase-student-file-store'
import { staffSessionEmail } from '../auth/staff-session-email'
import { defaultCourseId } from '../course'
import { handleStudent } from '../student'

export default apiRoute(async (event, { config, connection }) => {
  const [studentId, email, course] = await Promise.all([
    sessionStudentId(event),
    sessionEmail(event),
    createSupabaseCourseStore(connection).course(defaultCourseId),
  ])
  return handleStudent({
    sessionStudentId: studentId,
    email,
    courseId: defaultCourseId,
    moduleIds: course.modules.map(module => module.id),
    body: await readBody(event),
    activity: createSupabaseActivityLog(connection),
    profile: createSupabaseProfileStore(connection),
    mindmap: createSupabaseMindmapStore(connection),
    files: createSupabaseStudentFileStore(connection),
    lecturerEmails: config.lecturerEmails,
    staffEmail: () => staffSessionEmail(event),
  })
})
