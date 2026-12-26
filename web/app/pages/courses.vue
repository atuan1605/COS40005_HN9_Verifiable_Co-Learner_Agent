<script setup lang="ts">
import type { MyCoursesResponse } from '#shared/my-courses'
import ColorModeToggle from '~/components/ColorModeToggle.vue'
import PageLoading from '~/components/PageLoading.vue'
import { courseIllustration } from '~/my-courses/course-illustration'

definePageMeta({
  middleware: ['signed-in', 'staff-landing'],
})

useHead({ title: 'My courses' })

const requestFetch = useRequestFetch()
const { data, error, status, refresh } = useAsyncData(
  'my-courses',
  () => requestFetch<MyCoursesResponse>('/api/my-courses'),
  { lazy: true },
)

const headerLink = 'inline-flex min-h-11 w-fit items-center gap-1 rounded-md px-2 text-sm font-medium text-ink-600 hover:bg-ink-100 hover:text-ink-900 md:min-h-9'
const openLink = 'inline-flex min-h-11 w-full items-center justify-center rounded-md bg-accent px-4 text-sm font-medium text-on-accent shadow-xs hover:bg-accent-hover md:min-h-9'
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-muted">
    <main class="phone-safe mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 md:px-8 md:py-10">
      <div class="flex items-center justify-between gap-2">
        <NuxtLink to="/" :class="headerLink" class="-ml-2">
          <UIcon name="i-lucide-arrow-left" class="size-4 shrink-0" aria-hidden="true" />
          Back to Study
        </NuxtLink>
        <div class="flex items-center gap-1">
          <NuxtLink to="/profile" :class="headerLink">
            <UIcon name="i-lucide-user-round" class="size-4 shrink-0" aria-hidden="true" />
            Profile
          </NuxtLink>
          <NuxtLink to="/help" :class="headerLink">
            <UIcon name="i-lucide-circle-help" class="size-4 shrink-0" aria-hidden="true" />
            Help
          </NuxtLink>
          <ColorModeToggle />
        </div>
      </div>
      <header class="flex flex-col gap-1 text-center">
        <h1 class="text-2xl font-semibold tracking-tight text-ink-900">
          My courses
        </h1>
        <p class="text-sm text-ink-600">
          The courses you are enrolled in, and where you are in each.
        </p>
      </header>

      <div v-if="error && !data" role="alert" class="flex flex-col items-center gap-3 text-center">
        <p class="text-sm text-default">Your courses could not be loaded right now.</p>
        <button
          type="button"
          class="inline-flex min-h-11 items-center rounded-md border border-ink-300 bg-paper px-4 text-sm font-medium text-ink-900 shadow-xs hover:bg-ink-50 disabled:opacity-60 md:min-h-9"
          :disabled="status === 'pending'"
          @click="refresh()"
        >
          Try again
        </button>
      </div>
      <PageLoading v-else-if="!data" label="Opening your courses" />
      <div
        v-else-if="data.courses.length === 0"
        class="page-enter mx-auto flex w-full max-w-md flex-col items-center gap-2 rounded-xl border border-ink-200 bg-paper p-6 text-center shadow-xs"
      >
        <p class="text-sm font-medium text-ink-900">You are not enrolled in a course yet.</p>
        <p class="text-sm text-ink-700">Ask your lecturer to add you to their course with your student email.</p>
        <NuxtLink to="/help" class="inline-flex min-h-11 items-center rounded-md text-sm font-medium text-brand-700 underline underline-offset-2 hover:text-brand-800 md:min-h-8">
          Contacts on the Help page
        </NuxtLink>
      </div>
      <!-- Columns of one comfortable width, centred: one on a phone, up to three beside each
           other (narrower below xl, so three fit at 1024px), and four cards as two rows of two. -->
      <ul
        v-else
        class="page-enter mx-auto grid w-full grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),18rem))] justify-center gap-6 xl:grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),20rem))]"
        :class="data.courses.length === 4 ? 'max-w-[41.5rem]' : ''"
      >
        <li
          v-for="course in data.courses"
          :key="course.courseId"
          class="flex min-w-0 flex-col overflow-hidden rounded-xl border border-ink-200 bg-paper shadow-xs"
        >
          <img
            v-if="courseIllustration(course.courseId)"
            :src="courseIllustration(course.courseId)!"
            alt=""
            width="720"
            height="480"
            class="aspect-3/2 w-full object-cover"
          >
          <div v-else class="flex aspect-3/2 w-full items-center justify-center bg-brand-50 text-brand-600" aria-hidden="true">
            <UIcon name="i-lucide-book-open" class="size-12" />
          </div>
          <div class="flex min-w-0 flex-1 flex-col gap-4 p-4">
            <div class="flex min-w-0 flex-col gap-1">
              <h2 class="text-base font-semibold wrap-break-word text-ink-900">{{ course.title }}</h2>
              <p v-if="course.lecturerName" class="text-sm wrap-break-word text-ink-700">{{ course.lecturerName }}</p>
              <p v-if="course.lecturerDepartment" class="text-xs text-ink-500">{{ course.lecturerDepartment }}</p>
            </div>
            <!-- The details and the button sit at the bottom, so cards in a row line up. -->
            <div class="mt-auto flex min-w-0 flex-col gap-3">
              <!-- A course that could not be measured lists no modules, so it has no bar. -->
              <div v-if="course.progress.total > 0" class="flex flex-col gap-1.5">
                <div
                  class="h-1.5 overflow-hidden rounded-full bg-ink-200"
                  role="progressbar"
                  aria-label="Course progress"
                  :aria-valuenow="course.progress.percent"
                  aria-valuemin="0"
                  aria-valuemax="100"
                >
                  <div class="h-full rounded-full bg-emerald-500" :style="{ width: `${course.progress.percent}%` }" />
                </div>
                <p class="flex justify-between gap-2 text-xs text-ink-500 tabular-nums">
                  <span>{{ course.progress.mastered }}/{{ course.progress.total }} complete</span>
                  <span>{{ course.progress.percent }}%</span>
                </p>
              </div>
              <p class="text-sm wrap-break-word text-ink-700">
                {{ course.lastModule ? `Last module: ${course.lastModule.name}` : 'Not started yet' }}
              </p>
              <NuxtLink v-if="course.canOpen" to="/" :class="openLink">
                {{ course.lastModule ? 'Continue' : 'Start' }}<span class="sr-only">&nbsp;{{ course.title }}</span>
              </NuxtLink>
              <p v-else class="flex min-h-11 items-center justify-center rounded-md border border-ink-200 bg-ink-50 px-4 text-sm text-ink-600 md:min-h-9">
                Not available yet
              </p>
            </div>
          </div>
        </li>
      </ul>
    </main>
  </div>
</template>
