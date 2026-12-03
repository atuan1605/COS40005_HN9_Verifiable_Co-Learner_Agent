<script setup lang="ts">
// The icon-only Sign out on the navy staff headers, lecturer and administrator alike, with its
// tooltip. It signs out through useSignOut, so the tab forgets what it remembered of the person.
const signOut = useSignOut()
</script>

<template>
  <button
    type="button"
    class="group relative inline-flex size-11 items-center justify-center rounded-md text-feature-muted transition-colors hover:bg-feature-line hover:text-on-feature focus-visible:outline-2 focus-visible:outline-feature-accent md:size-9"
    aria-label="Sign out"
    @click="signOut"
  >
    <UIcon
      name="i-lucide-log-out"
      class="size-[18px] transition-transform group-hover:translate-x-0.5"
      aria-hidden="true"
    />
    <span
      class="pointer-events-none absolute top-full right-0 mt-2 rounded-md bg-ink-950 px-2 py-1 text-xs whitespace-nowrap text-on-feature opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      aria-hidden="true"
    >Sign out</span>
  </button>
</template>
