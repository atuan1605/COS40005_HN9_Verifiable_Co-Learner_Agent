import { apiRoute, type RouteContext } from '../api-route'
import { staffSessionEmail } from '../auth/staff-session-email'
import type { AdministratorCaller } from './administrator'

export interface AdminCall extends RouteContext {
  // Spread into the area's handler, which refuses anyone but the administrator.
  caller: AdministratorCaller
  body: unknown
}

// One administrator endpoint that takes a body: who is asking and what they sent.
export function adminRoute<Answer>(answer: (call: AdminCall) => Promise<Answer>) {
  return apiRoute(async (event, context) => answer({
    ...context,
    caller: { email: await staffSessionEmail(event), adminEmails: context.config.adminEmails },
    body: await readBody(event),
  }))
}
