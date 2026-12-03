<script setup lang="ts">
// Copies a full id the table shows shortened, and says so for a moment. The label names what is
// copied. Without text it is an icon button named "Copy <label>". With text it shows those words,
// which turn to "Copied" and are announced, and keeps the label after them as hidden text, so the
// accessible name still says whose id it is. Either way it is 44px tall on a phone.
const props = defineProps<{ value: string, label: string, text?: string }>()
const copied = ref(false)
let timer: ReturnType<typeof setTimeout> | null = null

async function copy() {
  try {
    await navigator.clipboard.writeText(props.value)
    copied.value = true
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => { copied.value = false }, 1500)
  }
  catch {
    // A browser that refuses the clipboard leaves the id in the title to select by hand.
  }
}
onBeforeUnmount(() => { if (timer) clearTimeout(timer) })
</script>

<template>
  <button
    type="button"
    class="shrink-0"
    :class="text ? 'admin-button secondary' : 'inline-flex size-11 items-center justify-center rounded-md text-ink-500 transition-colors hover:bg-ink-100 hover:text-ink-800 md:size-6'"
    :aria-label="text ? undefined : copied ? `${label} copied` : `Copy ${label}`"
    :title="copied ? 'Copied' : value"
    @click.stop="copy"
  >
    <svg
      v-if="!copied"
      aria-hidden="true"
      viewBox="0 0 24 24"
      class="size-3.5"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <rect
        x="9"
        y="9"
        width="12"
        height="12"
        rx="2"
      />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
    <svg
      v-else
      aria-hidden="true"
      viewBox="0 0 24 24"
      class="size-3.5 text-emerald-700"
      fill="none"
      stroke="currentColor"
      stroke-width="2.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
    <span
      v-if="text"
      aria-live="polite"
    >{{ copied ? 'Copied' : text }}</span>
    <span
      v-if="text"
      class="sr-only"
    >{{ ` (${label})` }}</span>
  </button>
</template>
