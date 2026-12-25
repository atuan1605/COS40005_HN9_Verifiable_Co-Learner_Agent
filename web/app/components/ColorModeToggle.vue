<script setup lang="ts">
// Light and dark, on every page's header. Until the reader presses it the app follows the
// system (nuxt.config.ts); the choice is then remembered by Nuxt's color mode. The icon is
// picked by CSS, so it is right before the app has started; the name waits for mounting,
// because the server cannot know the theme.
defineProps<{
  // The navy staff headers, or a light surface.
  tone?: 'paper' | 'feature'
  // A full-width labelled button, for the staff phone menus.
  labelled?: boolean
}>()

const colorMode = useColorMode()
const mounted = ref(false)
onMounted(() => { mounted.value = true })

const label = computed(() => {
  if (!mounted.value) return 'Change colour theme'
  return colorMode.value === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
})

function toggle() {
  colorMode.preference = colorMode.value === 'dark' ? 'light' : 'dark'
}
</script>

<template>
  <button
    type="button"
    class="inline-flex shrink-0 items-center justify-center rounded-md transition-colors"
    :class="[
      labelled ? 'min-h-12 gap-2 border border-feature-line text-sm font-medium' : 'size-11 md:size-9',
      tone === 'feature'
        ? 'text-feature-muted hover:bg-feature-line hover:text-on-feature focus-visible:outline-2 focus-visible:outline-feature-accent'
        : 'text-ink-600 hover:bg-ink-100 hover:text-ink-900',
    ]"
    :aria-label="label"
    :title="label"
    data-color-mode-toggle
    @click="toggle"
  >
    <UIcon name="i-lucide-moon" class="size-[18px] shrink-0 dark:hidden" aria-hidden="true" />
    <UIcon name="i-lucide-sun" class="hidden size-[18px] shrink-0 dark:block" aria-hidden="true" />
    <span v-if="labelled" aria-hidden="true">{{ label }}</span>
  </button>
</template>
