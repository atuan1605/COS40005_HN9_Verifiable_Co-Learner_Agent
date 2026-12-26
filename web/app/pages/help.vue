<script setup lang="ts">
import type { HelpResponse } from '#shared/help'
import ColorModeToggle from '~/components/ColorModeToggle.vue'
import PageLoading from '~/components/PageLoading.vue'

definePageMeta({
  middleware: ['signed-in'],
})

useHead({ title: 'Help' })

const requestFetch = useRequestFetch()
const { data: help, error, status, refresh } = useAsyncData(
  'help-contacts',
  () => requestFetch<HelpResponse>('/api/help'),
  { lazy: true },
)

const mailLink = 'inline-flex min-h-11 w-fit max-w-full min-w-0 items-center gap-2 rounded-md text-sm font-medium text-brand-700 underline underline-offset-2 hover:text-brand-800 md:min-h-8'
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-muted">
    <main class="phone-safe mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 md:px-8 md:py-10">
      <div class="flex items-center justify-between gap-2">
        <NuxtLink
          to="/"
          class="-ml-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-md px-2 text-sm font-medium text-ink-600 hover:bg-ink-100 hover:text-ink-900 md:min-h-8"
        >
          <UIcon name="i-lucide-arrow-left" class="size-4" aria-hidden="true" />
          {{ help?.staff ? 'Back' : 'Back to Study' }}
        </NuxtLink>
        <ColorModeToggle />
      </div>
      <header class="flex flex-col gap-1">
        <h1 class="text-2xl font-semibold tracking-tight text-ink-900">
          Help
        </h1>
        <p class="text-sm text-ink-500">
          Find whom to email about your course or a technical problem.
        </p>
      </header>

      <div v-if="error && !help" role="alert" class="flex flex-col items-start gap-3">
        <p class="text-sm text-default">The contacts could not be loaded right now.</p>
        <button
          type="button"
          class="inline-flex min-h-11 items-center rounded-md border border-ink-300 bg-paper px-4 text-sm font-medium text-ink-900 shadow-xs hover:bg-ink-50 disabled:opacity-60 md:min-h-9"
          :disabled="status === 'pending'"
          @click="refresh()"
        >
          Try again
        </button>
      </div>
      <PageLoading v-else-if="!help" label="Opening help" />
      <template v-else>
        <section v-if="!help.staff" aria-labelledby="help-courses-heading" class="page-enter flex flex-col overflow-hidden rounded-xl border border-ink-200 bg-paper shadow-xs">
          <div class="flex flex-col gap-1 border-b border-ink-200 p-4 md:px-6">
            <h2 id="help-courses-heading" class="text-base font-semibold text-ink-900">
              Your lecturers
            </h2>
            <p class="text-xs leading-4 text-ink-500">For questions about a course.</p>
          </div>
          <p v-if="help.courses.length === 0" class="p-4 text-sm text-ink-700 md:px-6">
            You are not enrolled in a course, so there is no lecturer to contact.
          </p>
          <ul v-else class="flex flex-col divide-y divide-ink-200">
            <li v-for="course in help.courses" :key="course.courseId" class="flex min-w-0 flex-col gap-1 p-4 md:px-6">
              <h3 class="text-sm font-medium wrap-break-word text-ink-900">{{ course.title }}</h3>
              <p v-if="course.lecturerName" class="text-sm wrap-break-word text-ink-700">{{ course.lecturerName }}</p>
              <p v-if="course.lecturerDepartment" class="text-xs wrap-break-word text-ink-500">{{ course.lecturerDepartment }}</p>
              <a v-if="course.lecturerEmail" :href="`mailto:${course.lecturerEmail}`" :class="mailLink">
                <UIcon name="i-lucide-mail" class="size-4 shrink-0" aria-hidden="true" />
                <span class="min-w-0 break-all">{{ course.lecturerEmail }}</span>
              </a>
              <p v-else class="text-sm text-ink-500">No lecturer is listed for this course.</p>
            </li>
          </ul>
        </section>

        <section aria-labelledby="help-owner-heading" class="page-enter flex min-w-0 flex-col gap-2 rounded-xl border border-ink-200 bg-paper p-4 shadow-xs md:px-6">
          <div class="flex flex-col gap-1">
            <h2 id="help-owner-heading" class="text-base font-semibold text-ink-900">
              Technical problems
            </h2>
            <p class="text-xs leading-4 text-ink-500">
              For trouble with the app itself, email the person who runs this system.
            </p>
          </div>
          <a v-if="help.ownerEmail" :href="`mailto:${help.ownerEmail}`" :class="mailLink">
            <UIcon name="i-lucide-mail" class="size-4 shrink-0" aria-hidden="true" />
            <span class="min-w-0 break-all">{{ help.ownerEmail }}</span>
          </a>
          <p v-else class="text-sm text-ink-700">No technical contact is available.</p>
        </section>
      </template>
    </main>
  </div>
</template>
