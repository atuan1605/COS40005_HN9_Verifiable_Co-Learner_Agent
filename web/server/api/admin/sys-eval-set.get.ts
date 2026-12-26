import { apiRoute } from '../../api-route'
import { staffSessionEmail } from '../../auth/staff-session-email'
import { createSupabaseEvalRecordStore } from '../../storage/supabase-sys-eval-record-store'
import { handleEvalSetRequest } from '../../sys-eval'

export default apiRoute(async (event, { config, connection }) => handleEvalSetRequest({
  email: await staffSessionEmail(event),
  adminEmails: config.adminEmails,
  section: getQuery(event).section,
  records: createSupabaseEvalRecordStore(connection),
}))
