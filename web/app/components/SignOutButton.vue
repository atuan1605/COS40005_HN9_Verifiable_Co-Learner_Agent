<script setup lang="ts">
// Sign out on the navy staff headers, lecturer and administrator alike. Below lg it shows its
// label; from lg it is an icon whose label shows as a tooltip. It signs out through useSignOut,
// so the tab forgets what it remembered of the person.
const signOut = useSignOut()
</script>

<template>
  <button
    type="button"
    class="group relative inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-3 text-sm font-medium text-feature-muted transition-colors hover:bg-feature-line hover:text-on-feature focus-visible:outline-2 focus-visible:outline-feature-accent md:min-h-9 lg:size-9 lg:px-0"
    aria-label="Sign out"
    @click="signOut"
  >
    <UIcon
      name="i-lucide-log-out"
      class="size-[18px] shrink-0 transition-transform group-hover:translate-x-0.5"
      aria-hidden="true"
    />
    <span
      class="whitespace-nowrap lg:pointer-events-none lg:absolute lg:top-full lg:right-0 lg:mt-2 lg:rounded-md lg:bg-ink-950 dark:lg:bg-feature-line lg:px-2 lg:py-1 lg:text-xs lg:font-normal lg:text-on-feature lg:opacity-0 lg:shadow-md lg:transition-opacity lg:group-hover:opacity-100 lg:group-focus-visible:opacity-100"
      aria-hidden="true"
    >Sign out</span>
  </button>
</template>
