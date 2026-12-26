<script setup lang="ts">
import PageLoading from '~/components/PageLoading.vue'
import ReviewNavbar from '~/components/review/ReviewNavbar.vue'
import UnavailableNotice from '~/components/UnavailableNotice.vue'
import type { StaffConversation } from '#shared/staff-review'
import ChatMarkdown from '~/components/workspace/ChatMarkdown.vue'
import StudentText from '~/components/workspace/StudentText.vue'
import { bubbleClass, eventClass, metaClass, nameClass, portraitClass, portraitSrc } from '~/workspace/message-style'
import { dateMessages } from '~/workspace/conversation-dates'
import { zoneText } from '~/staff/local-time'

// The path is set here, not by the file name: a `[studentNumber]/` folder beside
// `[studentNumber].vue` would nest this page inside the review page.
definePageMeta({ path: '/review/:studentNumber/conversations/:moduleId', middleware: 'signed-in' })

const route = useRoute()
// The lecturer's place on the lecturer page, kept on the links back to the review.
const fromQuery = useCarriedFrom()
// While the navbar's phone menu is open, the page under it is inert.
const menuOpen = ref(false)
const studentNumber = String(route.params.studentNumber)
const moduleId = String(route.params.moduleId)
useHead({ title: `Conversation ${studentNumber}` })

// Opening the page is what writes the staff access log, so it is read once on
// the server, and again from the browser only when the reader asks to try again.
const { data, error, status, refresh } = useFetch<StaffConversation>('/api/staff/conversation', {
  key: `staff-conversation-${studentNumber}-${moduleId}`,
  query: { studentNumber, moduleId },
  getCachedData: () => undefined,
  lazy: true,
})

const refused = computed(() => error.value?.statusCode === 403 || error.value?.statusCode === 401)
const missing = computed(() => error.value?.statusCode === 404)
const unavailable = computed(() => Boolean(error.value) && !refused.value && !missing.value)

// Days and times are in the viewer's zone. It is UTC until the page mounts, so the server and the
// browser's first render draw the same text.
const timeZone = useViewerTimeZone()
const rows = computed(() => {
  const messages = data.value?.messages ?? []
  const dates = dateMessages(messages.map(message => ({ createdAt: message.time ?? undefined })), new Date(), timeZone.value)
  return messages.map((message, index) => ({ ...message, ...dates[index]!, sentAt: message.time }))
})
</script>

<template>
  <div class="review-subpage flex min-h-dvh flex-col bg-muted">
    <ReviewNavbar @menu="menuOpen = $event" />
    <main :inert="menuOpen" class="phone-safe-bottom mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 p-4 md:p-8">
      <NuxtLink :to="{ path: `/review/${studentNumber}`, query: fromQuery }" class="inline-flex min-h-11 items-center gap-1.5 self-start rounded-md text-sm font-medium text-brand-700 hover:text-brand-800 md:min-h-8">
        <UIcon name="i-lucide-arrow-left" class="size-4" aria-hidden="true" />
        Back to the review
      </NuxtLink>
      <p v-if="refused" role="alert" class="max-w-sm text-sm text-default">
        You can only review students enrolled in a course you own.
      </p>
      <p v-else-if="missing" role="alert" class="max-w-sm text-sm text-default">
        There is no such conversation.
      </p>
      <UnavailableNotice v-else-if="unavailable" :pending="status === 'pending'" @retry="refresh()">
        This page is unavailable right now.
      </UnavailableNotice>
      <template v-else-if="data">
        <section class="page-enter flex flex-col gap-1">
          <h1 class="text-xl font-semibold tracking-tight text-highlighted [overflow-wrap:anywhere]">
            {{ data.moduleName }}
          </h1>
          <p class="text-sm text-muted [overflow-wrap:anywhere]">
            {{ data.student.displayName }} · <span class="font-mono">{{ data.student.studentNumber }}</span> · times in {{ zoneText(timeZone) }}
          </p>
        </section>

        <p v-if="!rows.length" class="text-sm text-muted">
          No messages yet.
        </p>
        <ol v-else class="flex flex-col gap-4 rounded-lg border border-default bg-default p-3 shadow-xs md:p-4" data-testid="review-conversation">
          <template v-for="row in rows" :key="row.id">
            <li v-if="row.day" class="flex w-full items-center gap-3" data-day-separator>
              <span class="h-px flex-1 bg-ink-200" aria-hidden="true" />
              <span class="text-xs font-medium text-ink-500">{{ row.day }}</span>
              <span class="h-px flex-1 bg-ink-200" aria-hidden="true" />
            </li>
            <li
              :id="`message-${row.id}`"
              class="flex w-full scroll-mt-4"
              :class="row.author === 'event' ? 'justify-center' : row.author === 'student' ? 'justify-end' : 'justify-start'"
              :data-author="row.author"
            >
              <p v-if="row.author === 'event'" :class="eventClass" class="whitespace-pre-wrap [overflow-wrap:anywhere]">
                System · {{ row.text }}<template v-if="row.sentAt">
                  · <time :datetime="row.sentAt">{{ row.time }}</time></template>
              </p>
              <div v-else class="flex max-w-full items-start gap-2 sm:max-w-[96%] sm:gap-3" :class="row.author === 'student' ? 'flex-row-reverse' : 'flex-row'">
                <span class="mt-0.5 size-6 shrink-0 overflow-hidden rounded border sm:size-10" :class="portraitClass[row.author]" aria-hidden="true">
                  <img :src="portraitSrc[row.author]" alt="" class="size-full object-cover [image-rendering:pixelated]">
                </span>
                <article class="w-fit max-w-full min-w-0 text-sm/6 break-words" :class="bubbleClass[row.author]">
                  <p class="mb-1 flex items-baseline gap-2">
                    <span class="text-xs font-semibold" :class="nameClass[row.author]">
                      {{ row.author === 'student' ? data.student.displayName : 'Teacher agent' }}
                    </span>
                    <time v-if="row.sentAt" :datetime="row.sentAt" class="ml-auto pl-2 text-xs tabular-nums" :class="metaClass[row.author]">{{ row.time }}</time>
                  </p>
                  <StudentText v-if="row.author === 'student'" :text="row.text" class="whitespace-pre-wrap" />
                  <ChatMarkdown v-else :text="row.text" :writing="false" />
                </article>
              </div>
            </li>
          </template>
        </ol>
      </template>
      <PageLoading v-else label="Opening the conversation" />
    </main>
  </div>
</template>
