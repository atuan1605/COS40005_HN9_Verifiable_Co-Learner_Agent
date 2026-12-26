import { apiRoute } from '../../api-route'
import { staffSessionEmail } from '../../auth/staff-session-email'
import { createSupabaseEvalRecordStore } from '../../storage/supabase-sys-eval-record-store'
import { handleEvalRecordsRequest } from '../../sys-eval'

export default apiRoute(async (event, { config, connection }) => handleEvalRecordsRequest({
  email: await staffSessionEmail(event),
  adminEmails: config.adminEmails,
  store: createSupabaseEvalRecordStore(connection),
}, getQuery(event).section))
