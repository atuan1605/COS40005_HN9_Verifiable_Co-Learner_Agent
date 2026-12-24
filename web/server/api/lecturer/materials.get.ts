import { apiRoute } from '../../api-route'
import { staffSessionEmail } from '../../auth/staff-session-email'
import { extraMaterialIndexing } from '../../lecturer/extra-material-indexing'
import { handleExtraMaterials } from '../../lecturer/handle-lecturer'
import { createSupabaseLecturerStore } from '../../storage/supabase-lecturer-store'

export default apiRoute(async (event, { config, connection }) => handleExtraMaterials({
  email: await staffSessionEmail(event),
  lecturerEmails: config.lecturerEmails,
  store: createSupabaseLecturerStore(connection),
  materials: extraMaterialIndexing(event, connection),
  courseId: getQuery(event).courseId,
}))
