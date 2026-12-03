<script setup lang="ts">
// What an administrator page shows when its read fails: refused for anyone who is not the
// administrator, otherwise a way to try again or go back to Decisions.
defineProps<{ refused: boolean }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <div
    role="alert"
    class="page-enter mx-auto my-12 flex max-w-md flex-col items-center gap-4 text-center"
  >
    <h1 class="text-lg font-semibold text-highlighted">
      {{ refused ? 'This page is for the administrator' : 'This page could not be read' }}
    </h1>
    <p class="text-sm text-muted">
      {{ refused
        ? 'Sign in with the administrator account to open it.'
        : 'The server did not answer. It may be a passing fault, so try again.' }}
    </p>
    <div class="flex flex-wrap justify-center gap-2">
      <NuxtLink
        v-if="refused"
        to="/sign-in"
        class="inline-flex min-h-11 items-center rounded-md bg-accent px-4 text-sm font-medium text-on-accent hover:bg-accent-hover md:min-h-9"
      >
        Sign in
      </NuxtLink>
      <template v-else>
        <button
          type="button"
          class="inline-flex min-h-11 items-center rounded-md bg-accent px-4 text-sm font-medium text-on-accent hover:bg-accent-hover md:min-h-9"
          @click="$emit('retry')"
        >
          Try again
        </button>
        <NuxtLink
          to="/admin"
          class="inline-flex min-h-11 items-center rounded-md border border-default px-4 text-sm font-medium text-default hover:bg-elevated md:min-h-9"
        >
          Go to Decisions
        </NuxtLink>
      </template>
    </div>
  </div>
</template>
