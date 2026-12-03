import { initialStudyPanelWidths } from '~/workspace/layout'

// Signing out ends the Supabase session and drops what this tab remembered of
// the student, so the next person on the device starts from the defaults.
// Call it in setup: useState needs the Nuxt context, which an awaited click
// handler no longer has.
export function useSignOut() {
  const { $supabase } = useNuxtApp()
  const pictureUrl = useState<string | null>('student-picture-url', () => null)
  const studyPanelWidths = useState('study-panel-widths', initialStudyPanelWidths)

  return async function signOut() {
    await $supabase.auth.signOut()
    pictureUrl.value = null
    studyPanelWidths.value = initialStudyPanelWidths()
    await navigateTo('/sign-in')
  }
}
