<script setup lang="ts">
import type { ProgressView } from '#shared/turn'

// What the student has finished and where to focus. Mastery per module is the
// roadmap's bar above; this adds the passed exercises with their attempts. It shows
// nothing of the review signals or the activity log.
defineProps<{
  progress: ProgressView
}>()

function attemptsLabel(attempts: number): string {
  return attempts === 1 ? '1 attempt' : `${attempts} attempts`
}
</script>

<template>
  <section
    class="flex flex-col gap-3 border-t border-ink-200 px-2.5 pt-4 md:max-lg:w-64 md:max-lg:shrink-0 md:max-lg:border-t-0 md:max-lg:border-l md:max-lg:pt-0 md:max-lg:pl-6"
    aria-labelledby="progress-heading"
  >
    <h3 id="progress-heading" class="flex items-baseline justify-between gap-2 text-xs font-medium text-ink-500">
      Exercises passed
      <span class="tabular-nums">{{ progress.completedExercises.length }}</span>
    </h3>
    <p
      v-if="progress.completedExercises.length === 0"
      class="text-xs/5 text-ink-500"
    >
      None yet. Pass an exercise and it appears here.
    </p>
    <ul
      v-else
      class="flex flex-col gap-2.5 md:max-lg:max-h-16 md:max-lg:overflow-y-auto"
    >
      <li
        v-for="item in progress.completedExercises"
        :key="`${item.moduleId}/${item.exerciseId}`"
        class="flex items-start justify-between gap-3"
      >
        <span class="min-w-0">
          <span class="block text-sm text-ink-800">{{ item.title }}</span>
          <span class="block truncate text-xs text-ink-500">{{ item.moduleName }}</span>
        </span>
        <span class="mt-0.5 shrink-0 text-xs text-ink-500 tabular-nums">{{ attemptsLabel(item.attempts) }}</span>
      </li>
    </ul>
  </section>
</template>
