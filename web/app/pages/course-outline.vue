<script setup lang="ts">
import type { CourseOutline } from '#shared/course-outline'

definePageMeta({
  middleware: ['signed-in', 'staff-landing'],
})

useHead({ title: 'Course outline' })

const { data: outline, error } = await useFetch<CourseOutline>('/api/course-outline', {
  headers: useRequestHeaders(['cookie']),
})

function count(n: number, one: string): string {
  return `${n} ${one}${n === 1 ? '' : 's'}`
}
</script>

<template>
  <main class="phone-safe mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 bg-default px-4 py-8 md:px-8">
    <p class="text-sm">
      <NuxtLink to="/" class="text-brand-700 underline">Back to the workspace</NuxtLink>
    </p>
    <p v-if="error" role="alert" class="rounded-sm border border-rose-200/80 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
      The course outline could not be loaded. Try again.
    </p>
    <template v-else-if="outline">
      <div class="flex flex-col gap-1">
        <h1 class="text-xl font-semibold text-highlighted text-balance">
          Course outline
        </h1>
        <p class="text-sm/6 text-muted">
          {{ outline.title }}. A module counts as mastered at {{ outline.masteryPercent }}% mastery.
        </p>
      </div>
      <section v-for="part in outline.parts" :key="part.name" class="flex flex-col gap-3" :aria-label="part.name">
        <h2 class="font-mono text-[11px] leading-4 tracking-[0.55px] text-ink-500 uppercase">
          {{ part.name }}
        </h2>
        <ol class="flex flex-col gap-2">
          <li
            v-for="module in part.modules"
            :key="module.id"
            class="flex flex-col gap-1 rounded-lg border border-ink-200 bg-paper p-4"
          >
            <h3 class="text-sm leading-5 font-semibold text-ink-900 [overflow-wrap:anywhere]">
              {{ module.number }}. {{ module.name }}
            </h3>
            <p v-if="module.summary" class="text-sm/5 text-ink-700 text-pretty">
              {{ module.summary }}
            </p>
            <p class="text-xs leading-4 text-ink-500">
              {{ module.available ? `${count(module.quizCount, 'quiz question')} · ${count(module.exerciseCount, 'exercise')}` : 'Not available yet' }}
            </p>
          </li>
        </ol>
      </section>
    </template>
  </main>
</template>
