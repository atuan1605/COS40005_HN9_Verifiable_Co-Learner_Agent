<script setup lang="ts">
import AdminPageTitle from '~/components/admin/AdminPageTitle.vue'
import EvalSection from '~/components/admin/sys-eval/EvalSection.vue'
import SectionNav from '~/components/admin/sys-eval/SectionNav.vue'
import SecuritySection from '~/components/admin/sys-eval/SecuritySection.vue'
import { createRunWakeLock } from '~/security/wake-lock'
import type { RunWakeLock } from '~/security/wake-lock'

definePageMeta({ layout: 'admin', middleware: 'signed-in' })
useHead({ title: 'SysEval' })

const { place } = useSysEvalRoute()
const { running } = useSysEvalRuns()

// Results of a live run are kept only in this tab, so closing or reloading it mid-run asks first.
function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (running.value) event.preventDefault()
}

// A phone that rests or switches apps usually drops the stream, and the server saves the run as
// cancelled, so the screen stays awake while a run streams. The browser drops the lock on a hidden
// page; it is taken again when the page shows. Leaving the page lets the screen sleep.
let wakeLock: RunWakeLock | null = null
function syncWakeLock() {
  void wakeLock?.sync({ streaming: running.value, visible: document.visibilityState === 'visible' })
}
watch(running, syncWakeLock)

onMounted(() => {
  window.addEventListener('beforeunload', warnBeforeUnload)
  wakeLock = createRunWakeLock('wakeLock' in navigator ? navigator.wakeLock : undefined)
  document.addEventListener('visibilitychange', syncWakeLock)
  syncWakeLock()
})
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', warnBeforeUnload)
  document.removeEventListener('visibilitychange', syncWakeLock)
  void wakeLock?.release()
  wakeLock = null
})
</script>

<template>
  <div class="flex min-w-0 flex-col gap-6">
    <AdminPageTitle
      title="SysEval"
      description="Runs the live system against fixed cases. Every case passes or fails by a fixed rule."
    />
    <SectionNav :current="place.section" />
    <SecuritySection v-if="place.section === 'security'" />
    <EvalSection
      v-else
      :key="place.section"
      :section="place.section"
    />
  </div>
</template>
