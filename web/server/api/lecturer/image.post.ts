import { apiRoute } from '../../api-route'
import { staffSessionEmail } from '../../auth/staff-session-email'
import { handleCourseImage } from '../../lecturer/handle-lecturer'
import { createSupabaseCourseImageStore } from '../../storage/supabase-course-image-store'
import { createSupabaseLecturerStore } from '../../storage/supabase-lecturer-store'

export default apiRoute(async (event, { config, connection }) => {
  const body = await readBody(event) as { courseId?: unknown, image?: unknown } | null
  return handleCourseImage({
    email: await staffSessionEmail(event),
    lecturerEmails: config.lecturerEmails,
    store: createSupabaseLecturerStore(connection),
    images: createSupabaseCourseImageStore(connection),
    courseId: body?.courseId,
    image: body?.image,
  })
})
