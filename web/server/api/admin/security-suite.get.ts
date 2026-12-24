import { apiRoute } from '../../api-route'
import { staffSessionEmail } from '../../auth/staff-session-email'
import { handleSuiteRequest } from '../../cyber-security'
import { loadInjectionSuite } from '../../injection-suite-asset'

export default apiRoute(async (event, { config }) => handleSuiteRequest({
  email: await staffSessionEmail(event),
  adminEmails: config.adminEmails,
  load: loadInjectionSuite,
}))
