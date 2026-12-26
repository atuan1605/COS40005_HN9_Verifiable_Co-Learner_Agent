<script setup lang="ts">
import { interviewAnswerLimit } from '#shared/interview'
import { endReasonTexts, type InterviewPageState, lockedTexts, minutesLeft, openQuestion, startNotice } from '~/workspace/interview'
import { dateTimeText } from '~/staff/local-time'
import BusySpinner from '~/components/BusySpinner.vue'

// The student's Interview, a course page in the middle column. What it holds lives with the
// workspace page, so typed text is still here after a visit to a module.
const props = defineProps<{ state: InterviewPageState }>()

const emit = defineEmits<{
  close: []
  read: []
  start: []
  type: [text: string, inputType: string]
  send: []
  end: []
}>()

const view = computed(() => props.state.view)
const question = computed(() => openQuestion(view.value))
const past = computed(() => view.value?.past ?? [])
const tooLong = computed(() => props.state.draft.length > interviewAnswerLimit)
const timeZone = useViewerTimeZone()

// The countdown runs from the server's `now`; at zero the server is asked what happened.
const clock = ref(Date.now())
let ticking: ReturnType<typeof setInterval> | undefined
const minutes = computed(() => view.value ? minutesLeft(view.value, Math.max(0, clock.value - props.state.receivedAt)) : 0)
onMounted(() => {
  emit('read')
  ticking = setInterval(() => {
    clock.value = Date.now()
    if (view.value?.state === 'unlocked' && minutes.value === 0) emit('read')
  }, 5000)
})
onBeforeUnmount(() => clearInterval(ticking))

// Ending is confirmed here on the page, never with a browser dialog.
const confirmingEnd = ref(false)
const endButton = ref<HTMLButtonElement | null>(null)
const keepButton = ref<HTMLButtonElement | null>(null)
async function askToEnd(open: boolean) {
  confirmingEnd.value = open
  await nextTick()
  ;(open ? keepButton : endButton).value?.focus()
}
watch(() => view.value?.current?.id, () => { confirmingEnd.value = false })

function onInput(event: Event) {
  emit('type', (event.target as HTMLTextAreaElement).value, (event as InputEvent).inputType ?? '')
}

const primaryButton = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-accent px-4 text-sm font-medium text-on-accent shadow-xs hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50'
const plainButton = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-ink-300 bg-paper px-4 text-sm font-medium text-ink-900 hover:bg-ink-50 disabled:cursor-not-allowed disabled:opacity-50'
</script>

<template>
  <section class="flex h-full min-h-0 min-w-0 flex-col border-r border-ink-200 bg-paper" aria-label="Interview">
    <header class="flex shrink-0 items-center justify-between gap-4 border-b border-ink-200 bg-paper px-4 max-md:sr-only md:h-14 md:px-6">
      <h1 class="text-lg font-semibold tracking-tight text-ink-900">
        Interview
      </h1>
      <button
        type="button"
        class="-mr-2 inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-ink-600 hover:bg-ink-100 hover:text-ink-900"
        @click="emit('close')"
      >
        <UIcon name="i-lucide-chevron-left" class="size-4" aria-hidden="true" />
        Back to module
      </button>
    </header>

    <div class="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-5 md:px-6">
      <div class="mx-auto flex min-w-0 max-w-2xl flex-col gap-5 [overflow-wrap:anywhere]">
        <template v-if="!view">
          <template v-if="state.error">
            <p role="alert" class="text-sm text-rose-700">{{ state.error }}</p>
            <button type="button" :class="plainButton" class="self-start" @click="emit('read')">Try again</button>
          </template>
          <p v-else role="status" class="flex items-center gap-2 text-sm text-ink-500">
            <BusySpinner />Opening your interview
          </p>
        </template>

        <template v-else-if="view.state === 'locked' || view.state === 'missed'">
          <div class="flex flex-col items-center gap-3 rounded-lg border border-ink-200 bg-ink-50 px-4 py-8 text-center">
            <span class="grid size-16 place-items-center rounded-full bg-brand-100 text-brand-700" data-interview-lock>
              <UIcon name="i-lucide-lock" class="size-8" aria-hidden="true" />
            </span>
            <p v-for="text in lockedTexts(view.state)" :key="text" class="text-sm text-ink-800">{{ text }}</p>
            <button type="button" :class="plainButton" @click="emit('read')">Check again</button>
          </div>
        </template>

        <template v-else-if="view.state === 'unlocked'">
          <p class="text-base font-semibold text-ink-900" role="status">Start within {{ minutes }} min</p>
          <p class="rounded-lg border border-brand-200 bg-brand-50 p-4 text-sm/6 text-ink-800">{{ startNotice }}</p>
          <p class="text-sm text-ink-600">{{ view.questionCount }} questions, one at a time. There is no time limit once you start.</p>
          <p v-if="state.error" role="alert" class="text-sm text-rose-700">{{ state.error }}</p>
          <button type="button" :class="primaryButton" class="sm:self-start" :disabled="state.busy !== ''" :aria-busy="state.busy === 'start'" @click="emit('start')">
            <BusySpinner v-if="state.busy === 'start'" />Start
          </button>
        </template>

        <!-- Always mounted, so each new question is announced. -->
        <div aria-live="polite" aria-atomic="true" :class="view?.state === 'in_progress' ? '' : 'sr-only'">
          <template v-if="view?.current && question">
            <h2 class="text-xs font-medium text-ink-500">Question {{ question.number }} of {{ view.current.questionCount }}</h2>
            <p id="interview-question" class="mt-1 text-base/7 whitespace-pre-wrap text-ink-900">{{ question.question }}</p>
          </template>
        </div>

        <template v-if="view?.state === 'in_progress'">
          <form v-if="question" class="flex min-w-0 flex-col gap-2" @submit.prevent="emit('send')">
            <label for="interview-answer" class="sr-only">Your answer</label>
            <textarea
              id="interview-answer"
              rows="7"
              :value="state.draft"
              :readonly="state.busy !== ''"
              placeholder="Answer in your own words"
              aria-describedby="interview-question"
              class="w-full min-w-0 resize-y rounded-md border border-ink-300 bg-paper px-3 py-2 text-base/6 text-ink-900 outline-none placeholder:text-ink-500 read-only:opacity-70 focus:border-brand-500 focus:ring-1 focus:ring-brand-500 md:text-sm/6"
              @input="onInput"
            />
            <p v-if="tooLong" role="alert" class="text-sm text-rose-700">
              Your answer is {{ state.draft.length }} characters. The most is {{ interviewAnswerLimit }}.
            </p>
            <p v-if="state.error" role="alert" class="text-sm text-rose-700">{{ state.error }}</p>
            <button type="submit" :class="primaryButton" class="sm:self-end" :disabled="state.busy !== '' || !state.draft.trim() || tooLong" :aria-busy="state.busy === 'answer'">
              <BusySpinner v-if="state.busy === 'answer'" />Send
            </button>
          </form>
          <div v-else class="flex flex-col items-start gap-3">
            <p role="status" class="text-sm text-ink-600">The next question is not ready yet.</p>
            <button type="button" :class="plainButton" @click="emit('read')">Check again</button>
          </div>

          <div class="border-t border-ink-200 pt-4">
            <div v-if="confirmingEnd" role="group" aria-labelledby="interview-end-title" class="flex flex-col gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4">
              <p id="interview-end-title" class="text-sm text-ink-900">
                End the interview now? You cannot continue it, and text you have not sent is not saved.
              </p>
              <div class="grid grid-cols-2 gap-2">
                <button ref="keepButton" type="button" :class="plainButton" @click="askToEnd(false)">Keep going</button>
                <button type="button" :class="plainButton" :disabled="state.busy !== ''" :aria-busy="state.busy === 'end'" @click="emit('end')">
                  <BusySpinner v-if="state.busy === 'end'" />End now
                </button>
              </div>
            </div>
            <button v-else ref="endButton" type="button" :class="plainButton" @click="askToEnd(true)">End early</button>
          </div>
        </template>

        <div v-if="state.unsent" role="alert" class="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 p-4">
          <p class="text-sm font-semibold text-ink-900">This answer was not saved. Copy it if you want to keep it.</p>
          <p class="text-xs text-ink-600">{{ state.unsent.question }}</p>
          <p class="text-sm whitespace-pre-wrap text-ink-900">{{ state.unsent.answer }}</p>
        </div>

        <!-- The student's own questions and answers. The newest is open once nothing else is waiting. -->
        <section v-if="past.length" aria-labelledby="interview-past-title" class="flex min-w-0 flex-col gap-2">
          <h2 id="interview-past-title" class="text-sm font-semibold text-ink-900">
            {{ view?.state === 'locked' ? 'Your interviews' : 'Earlier interviews' }}
          </h2>
          <details
            v-for="(interview, index) in past"
            :key="interview.id"
            class="min-w-0 rounded-lg border border-ink-200"
            :open="index === 0 && view?.state === 'locked'"
          >
            <summary class="flex min-h-11 cursor-pointer items-center px-4 py-2 text-sm font-medium text-ink-800 hover:bg-ink-50">
              {{ dateTimeText(interview.endedAt ?? interview.startedAt, timeZone) }}
            </summary>
            <div class="flex flex-col gap-4 border-t border-ink-200 p-4">
              <p v-if="interview.endReason" class="text-xs text-ink-500">{{ endReasonTexts[interview.endReason] }}</p>
              <ol class="flex flex-col gap-4">
                <li v-for="turn in interview.turns" :key="turn.number" class="flex min-w-0 flex-col gap-1.5">
                  <p class="text-sm font-medium whitespace-pre-wrap text-ink-900">{{ turn.number }}. {{ turn.question }}</p>
                  <p v-if="turn.answer !== null" class="rounded-md bg-self px-3 py-2 text-sm whitespace-pre-wrap text-on-self">{{ turn.answer }}</p>
                  <p v-else class="text-sm text-ink-500">Not answered</p>
                </li>
              </ol>
            </div>
          </details>
        </section>
      </div>
    </div>
  </section>
</template>
