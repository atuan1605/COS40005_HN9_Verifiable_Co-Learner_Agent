import { sessionStudentId, studentIdFromAuth } from '#shared/student-id'
import { whenStillOn } from '~/utils/after-navigation'

export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) {
    const event = useRequestEvent()
    if (!event || !(await sessionStudentId(event))) return navigateTo('/home')
    return
  }

  // In the browser the page changes at once and the check runs beside it: the
  // server already refuses a signed-out request, so waiting here would only hold
  // the old page on screen. A signed-out visitor still ends up on /home.
  const check = studentIdFromAuth(useNuxtApp().$supabase).then(studentId => studentId ? null : '/home')
  whenStillOn(useRouter(), to, check)
})
