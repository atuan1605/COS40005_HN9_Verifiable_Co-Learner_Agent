import { apiRoute } from '../../../api-route'
import { staffSessionEmail } from '../../../auth/staff-session-email'
import { parseRecordId } from '../../../cyber-security'
import { createSupabaseEvalRecordStore } from '../../../storage/supabase-sys-eval-record-store'
import { handleEvalRecordRequest } from '../../../sys-eval'

export default apiRoute(async (event, { config, connection }) => handleEvalRecordRequest({
  email: await staffSessionEmail(event),
  adminEmails: config.adminEmails,
  store: createSupabaseEvalRecordStore(connection),
}, parseRecordId(getRouterParam(event, 'id'))))
