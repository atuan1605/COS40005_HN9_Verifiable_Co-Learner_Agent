<script setup lang="ts">
import type { LecturerCourse } from '#shared/lecturer'
import { interviewQuestions, interviewStartMinutes } from '#shared/interview'
import InterviewPicker from '~/components/lecturer/InterviewPicker.vue'
import { wholeNumberIn, type LecturerInterviews } from '~/lecturer/interviews'

// The Interview controls above the student list: the minutes an unlock gives, unlocking everyone or
// chosen students, locking everyone, and the number of questions. On a phone they fold behind one button. The
// question before a lock that would end an Interview is pinned to the screen's foot, so it shows
// wherever the Lock was pressed.
const props = defineProps<{
  course: LecturerCourse
  interviews: LecturerInterviews
  // The server's clock now, for the minutes left to start.
  now: number
}>()
const minutes = ref<number | string>(interviewStartMinutes.default)
const picking = ref(false)

const view = computed(() => props.interviews.view.value)
const busy = computed(() => props.interviews.busy.value)
const loadFailed = computed(() => props.interviews.loadFailed.value)
const changeFailed = computed(() => props.interviews.changeFailed.value)
const pending = computed(() => props.interviews.pendingLock.value)
const open = ref(false)

const validMinutes = computed(() => wholeNumberIn(minutes.value, interviewStartMinutes))
// What is typed in the questions field; null shows the course's saved number.
const questionsDraft = ref<number | string | null>(null)
const questions = computed(() => questionsDraft.value ?? view.value?.questionCount ?? interviewQuestions.default)
const validQuestions = computed(() => wholeNumberIn(questions.value, interviewQuestions))

function unlockAll() {
  if (validMinutes.value !== null)
    props.interviews.change({ action: 'unlock', studentNumbers: 'all', minutes: validMinutes.value })
}
async function saveQuestions() {
  if (validQuestions.value === null) return
  if (await props.interviews.change({ action: 'set_question_count', questionCount: validQuestions.value }))
    questionsDraft.value = null
}

const endingText = computed(() => {
  const ending = pending.value?.ending ?? []
  if (ending.length !== 1) return `Locking ends the Interview of ${ending.length} students.`
  const name = props.course.students.find(student => student.studentNumber === ending[0])?.displayName ?? ending[0]
  return `Locking ends ${name}'s Interview.`
})
const keepButton = useTemplateRef<HTMLButtonElement>('keepButton')
watch(pending, value => value && nextTick(() => keepButton.value?.focus()))

const fieldClass = 'min-h-11 w-20 rounded-md border border-default bg-default px-3 text-base text-default md:text-sm'
const plainButton = 'min-h-11 rounded-md border border-default px-4 text-sm font-medium text-highlighted hover:border-brand-300 hover:bg-brand-50 disabled:opacity-50'
const filledButton = 'min-h-11 rounded-md bg-accent px-4 text-sm font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50'
</script>

<template>
  <div class="border-t border-default px-4 py-3 md:px-5" data-testid="interview-controls">
    <h3 class="mb-3 flex flex-wrap items-baseline gap-x-2 text-sm font-semibold text-highlighted">
      InterOn
      <span class="text-xs font-normal text-muted">Student interviews</span>
    </h3>
    <div v-if="loadFailed" class="flex flex-wrap items-center justify-between gap-2">
      <p role="alert" class="text-sm text-rose-700">Interview states are unavailable right now.</p>
      <button type="button" :class="plainButton" @click="interviews.load()">Try again</button>
    </div>
    <p v-else-if="!view" role="status" class="text-sm text-muted">Reading the Interview states…</p>
    <template v-else>
      <button
        type="button"
        class="flex w-full items-center justify-between gap-2 md:hidden"
        :class="plainButton"
        :aria-expanded="open"
        @click="open = !open"
      >
        Interview settings
        <UIcon :name="open ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="size-4" aria-hidden="true" />
      </button>
      <div class="flex flex-col gap-3 max-md:mt-3 md:flex-row md:flex-wrap md:items-end md:gap-x-6" :class="open ? '' : 'max-md:hidden'">
        <label class="flex items-center justify-between gap-2 text-sm text-default">
          Minutes to start the interview
          <input v-model="minutes" type="number" inputmode="numeric" :min="interviewStartMinutes.min" :max="interviewStartMinutes.max" :class="fieldClass">
        </label>
        <div class="grid gap-2 sm:grid-cols-3">
          <button type="button" :class="filledButton" :disabled="busy || validMinutes === null" @click="unlockAll">Unlock all interviews</button>
          <button type="button" :class="plainButton" :aria-expanded="picking" @click="picking = !picking">Unlock individual interviews</button>
          <button type="button" :class="plainButton" :disabled="busy" @click="interviews.lock('all')">Lock all interviews</button>
        </div>
        <form class="flex items-center justify-between gap-2 md:ml-auto" @submit.prevent="saveQuestions">
          <label class="flex flex-1 items-center justify-between gap-2 text-sm text-default">
            Interview questions
            <input
              :value="questions"
              type="number"
              inputmode="numeric"
              :min="interviewQuestions.min"
              :max="interviewQuestions.max"
              :class="fieldClass"
              @input="questionsDraft = ($event.target as HTMLInputElement).value"
            >
          </label>
          <button type="submit" :class="plainButton" :disabled="busy || validQuestions === null || validQuestions === view.questionCount">Save</button>
        </form>
        <button type="button" :class="plainButton" :disabled="busy" @click="interviews.load()">Refresh</button>
      </div>
      <p v-if="validMinutes === null" role="alert" class="mt-2 text-sm text-rose-700">
        Give whole minutes from {{ interviewStartMinutes.min }} to {{ interviewStartMinutes.max }}.
      </p>
      <p v-if="validQuestions === null" role="alert" class="mt-2 text-sm text-rose-700">
        Give {{ interviewQuestions.min }} to {{ interviewQuestions.max }} questions.
      </p>
      <InterviewPicker
        v-if="picking"
        :class="open ? '' : 'max-md:hidden'"
        :course="course"
        :interviews="interviews"
        :minutes="validMinutes"
        :now="now"
        @close="picking = false"
      />
      <p v-if="changeFailed" role="alert" class="mt-2 text-sm text-rose-700">That did not work. Try again.</p>
    </template>
  </div>

  <div
    v-if="pending"
    role="alertdialog"
    aria-labelledby="interview-lock-question"
    class="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md flex-col gap-3 rounded-xl border border-amber-300 bg-paper p-4 shadow-lg"
    @keydown.esc="interviews.cancelLock()"
  >
    <p id="interview-lock-question" class="text-sm font-medium text-highlighted [overflow-wrap:anywhere]">{{ endingText }}</p>
    <div class="grid grid-cols-2 gap-2">
      <button ref="keepButton" type="button" :class="plainButton" @click="interviews.cancelLock()">Keep going</button>
      <button type="button" :class="filledButton" :disabled="busy" @click="interviews.confirmLock()">End and lock interview</button>
    </div>
  </div>
</template>
