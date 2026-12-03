import { staffLanding } from '~/staff/landing'
import { whenStillOn } from '~/utils/after-navigation'

// Staff are never students, so opening the course sends each member of staff
// to their own page. A move within `/`, such as a layout switch, is not a
// fresh opening and is left alone.
export default defineNuxtRouteMiddleware(async (to, from) => {
  if (to.path !== '/') return
  if (import.meta.server) {
    const destination = await staffLanding(useRequestFetch())
    if (destination) return navigateTo(destination, { replace: true })
    return
  }
  if (from.path === '/' && from.fullPath !== to.fullPath) return

  // In the browser the page changes at once and the role is asked beside it, so
  // a student never waits on it; a member of staff moves on when it answers.
  const role = (url: string) => $fetch(url as '/api/staff-role')
  whenStillOn(useRouter(), to, staffLanding(role))
})
