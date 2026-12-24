import { apiRoute } from '../../api-route'
import { staffSessionEmail } from '../../auth/staff-session-email'
import { handleRecordsRequest } from '../../cyber-security'
import { createSupabaseCyberTestRecordStore } from '../../storage/supabase-cyber-test-record-store'

export default apiRoute(async (event, { config, connection }) => handleRecordsRequest({
  email: await staffSessionEmail(event),
  adminEmails: config.adminEmails,
  store: createSupabaseCyberTestRecordStore(connection),
}))
