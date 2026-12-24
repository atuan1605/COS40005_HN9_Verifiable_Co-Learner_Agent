import { apiRoute } from '../api-route'
import { staffSessionEmail } from '../auth/staff-session-email'
import { staffRole } from '../staff/staff-role'

export default apiRoute(async (event, { config }) => {
  return staffRole({
    email: await staffSessionEmail(event),
    adminEmails: config.adminEmails,
    lecturerEmails: config.lecturerEmails,
  })
})
