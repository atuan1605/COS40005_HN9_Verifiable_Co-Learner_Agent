import { createClient } from '@supabase/supabase-js'
import { apiRoute } from '../api-route'
import { handleSignInCode } from '../auth/handle-sign-in-code'

export default apiRoute(async (event, { config }) => {
  await handleSignInCode({
    body: await readBody(event),
    async sendCode(email) {
      const supabase = createClient(config.public.supabaseUrl, config.public.supabasePublishableKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
      const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } })
      if (error) throw createError({ statusCode: error.status === 429 ? 429 : 502, statusMessage: error.status === 429 ? 'Too many codes asked for. Wait a minute and try again.' : 'The code could not be sent. Try again.' })
    },
  })
  return { sent: true }
})
