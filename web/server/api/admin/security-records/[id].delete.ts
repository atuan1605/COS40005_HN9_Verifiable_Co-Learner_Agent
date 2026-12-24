import { apiRoute } from '../../../api-route'
import { staffSessionEmail } from '../../../auth/staff-session-email'
import { handleDeleteRecordRequest, parseRecordId } from '../../../cyber-security'
import { createSupabaseCyberTestRecordStore } from '../../../storage/supabase-cyber-test-record-store'

export default apiRoute(async (event, { config, connection }) => handleDeleteRecordRequest({
  email: await staffSessionEmail(event),
  adminEmails: config.adminEmails,
  store: createSupabaseCyberTestRecordStore(connection),
}, parseRecordId(getRouterParam(event, 'id'))))
