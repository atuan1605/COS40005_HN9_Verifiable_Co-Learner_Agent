import { apiRoute } from '../../api-route'
import { staffSessionEmail } from '../../auth/staff-session-email'
import { extraMaterialIndexing } from '../../lecturer/extra-material-indexing'
import { handleExtraMaterials } from '../../lecturer/handle-lecturer'
import { createSupabaseLecturerStore } from '../../storage/supabase-lecturer-store'

// Index one published file again.
export default apiRoute(async (event, { config, connection }) => {
  const body = await readBody(event) as { courseId?: unknown, url?: unknown } | null
  return handleExtraMaterials({
    email: await staffSessionEmail(event),
    lecturerEmails: config.lecturerEmails,
    store: createSupabaseLecturerStore(connection),
    materials: extraMaterialIndexing(event, connection),
    courseId: body?.courseId,
    retry: body?.url ?? null,
  })
})
