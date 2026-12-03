<script setup lang="ts">
import type { QuizQuestionView, QuizSelection } from '#shared/turn'
import { quizProgress, quizProgressText } from '~/workspace/quiz-progress'
import BusySpinner from '../BusySpinner.vue'
import InlineText from './InlineText.vue'

const props = defineProps<{
  questions: readonly QuizQuestionView[]
  // The question whose answer is being marked, if any. While one is marked, no
  // other choice can be picked: the answer replaces the whole workspace.
  answeringId?: string
  // The choice being marked, shown with a spinner.
  answeringChoice?: number
}>()

const emit = defineEmits<{
  answer: [answer: QuizSelection]
}>()

const letters = ['A', 'B', 'C', 'D']

// The quiz starts collapsed and is not remembered: every visit to the module
// starts closed again. Its header says how far the student is, so they need not open it to know.
const open = ref(false)
const practisingId = ref<string | null>(null)
const progress = computed(() => quizProgressText(quizProgress(props.questions)))
const toneClass = { plain: '', right: 'font-medium text-emerald-700', retry: 'font-medium text-rose-700' } as const

watch(() => props.answeringId, (answeringId, previous) => {
  if (!answeringId && previous === practisingId.value) practisingId.value = null
})

// A question locks once answered. One answered wrongly can be tried again until
// it is right; each try counts toward mastery, and the correct choice and the
// explanation show only once the student has chosen it. Retrying is a mode, so it
// shows as a banner with a way out, and the last wrong pick stays marked.
function locked(question: QuizQuestionView): boolean {
  return Boolean(props.answeringId) || (question.result !== null && practisingId.value !== question.id)
}

function pick(question: QuizQuestionView, choice: number) {
  if (locked(question)) return
  emit('answer', { questionId: question.id, choice, practice: practisingId.value === question.id })
}

function marking(question: QuizQuestionView, choice: number): boolean {
  return props.answeringId === question.id && props.answeringChoice === choice
}

function lastWrong(question: QuizQuestionView, choice: number): boolean {
  return practisingId.value === question.id && question.result?.choice === choice && !question.result.correct
}

function choiceState(question: QuizQuestionView, choice: number): 'idle' | 'correct' | 'wrong' {
  const result = question.result
  if (!result || practisingId.value === question.id) return 'idle'
  if (result.correctIndex !== null && choice === result.correctIndex) return 'correct'
  if (choice === result.choice) return result.correct ? 'correct' : 'wrong'
  return 'idle'
}

function choiceClass(question: QuizQuestionView, choice: number): string {
  const state = choiceState(question, choice)
  if (state === 'correct') return 'cursor-not-allowed border-emerald-300 bg-emerald-50 text-emerald-900'
  if (state === 'wrong') return 'cursor-not-allowed border-rose-300 bg-rose-50 text-rose-900'
  if (question.result !== null && practisingId.value !== question.id) return 'cursor-not-allowed border-ink-200 bg-ink-50 text-ink-500'
  if (props.answeringId) return 'cursor-wait border-ink-200 bg-paper text-ink-700'
  if (lastWrong(question, choice)) return 'border-dashed border-rose-300 bg-paper text-ink-500 hover:border-brand-300 hover:bg-brand-50'
  return 'border-ink-200 bg-paper text-ink-700 hover:border-brand-300 hover:bg-brand-50 active:scale-[0.99]'
}
</script>

<template>
  <section
    class="flex flex-col gap-4 rounded-[8px] border border-ink-200 bg-ink-50/70 px-4 py-4 md:px-5"
    aria-label="Module quiz"
  >
    <button
      type="button"
      class="-m-2 flex min-h-11 items-center justify-between gap-3 rounded-[6px] p-2 text-left hover:bg-ink-100/70"
      :aria-expanded="open"
      @click="open = !open"
    >
      <span class="flex min-w-0 flex-col gap-0.5">
        <span class="text-sm leading-5 font-semibold text-ink-900">Test your knowledge</span>
        <span class="text-xs leading-5 text-ink-500 tabular-nums">
          <template v-for="(part, index) in progress" :key="part.text">
            <template v-if="index > 0"> · </template><span :class="toneClass[part.tone]">{{ part.text }}</span>
          </template>
        </span>
      </span>
      <svg
        viewBox="0 0 24 24"
        class="size-4 shrink-0 text-ink-500 transition-transform duration-200 motion-reduce:transition-none"
        :class="open ? 'rotate-180' : ''"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        aria-hidden="true"
      ><path d="M6 9l6 6 6-6" /></svg>
    </button>

    <ol v-if="open" class="flex flex-col gap-5">
      <li
        v-for="(question, index) in props.questions"
        :key="question.id"
        class="flex flex-col gap-2.5"
      >
        <p class="text-[13px] leading-5 font-medium text-ink-800">
          <span class="text-ink-400">{{ index + 1 }}.</span>{{ ' ' }}<InlineText :text="question.prompt" />
        </p>

        <div
          v-if="practisingId === question.id"
          class="flex items-center justify-between gap-2 rounded-[6px] border border-brand-200 bg-brand-50 px-3 py-1.5"
          role="status"
        >
          <p class="text-xs leading-5 text-brand-800">
            <span class="font-semibold">Retrying.</span> Pick another answer. This try counts toward mastery.
          </p>
          <button
            type="button"
            class="min-h-11 shrink-0 px-1 text-xs font-medium text-ink-600 hover:text-ink-900 md:min-h-7"
            :disabled="Boolean(answeringId)"
            @click="practisingId = null"
          >
            Cancel
          </button>
        </div>

        <div class="flex flex-col gap-1.5">
          <button
            v-for="(choice, choiceIndex) in question.choices"
            :key="choiceIndex"
            type="button"
            class="flex items-start gap-2 rounded-[6px] border px-3 py-2 text-left text-[13px] leading-5 transition-[color,background-color,border-color,transform] duration-100 motion-reduce:transition-none"
            :class="choiceClass(question, choiceIndex)"
            :aria-pressed="practisingId === question.id ? undefined : question.result?.choice === choiceIndex"
            :aria-busy="marking(question, choiceIndex) ? true : undefined"
            :disabled="locked(question)"
            @click="pick(question, choiceIndex)"
          >
            <span class="font-mono text-[11px] leading-5 text-ink-400">{{ letters[choiceIndex] }}</span>
            <span class="min-w-0 flex-1"><InlineText :text="choice" /></span>
            <span
              v-if="lastWrong(question, choiceIndex)"
              class="mt-0.5 shrink-0 rounded-full bg-rose-50 px-2 text-[11px] leading-4 font-medium text-rose-700"
            >Your last pick</span>
            <span
              v-if="marking(question, choiceIndex)"
              class="mt-1 text-brand-600"
            ><BusySpinner /></span>
          </button>
        </div>

        <div
          v-if="question.result && practisingId !== question.id"
          class="flex flex-col gap-1 rounded-[6px] border bg-paper px-3 py-2"
          :class="question.result.correct ? 'border-emerald-200' : 'border-rose-200'"
        >
          <p
            class="text-xs leading-5 font-semibold"
            :class="question.result.correct ? 'text-emerald-700' : 'text-rose-700'"
          >
            {{ question.result.correct ? 'Correct' : 'Not quite' }}
          </p>
          <p v-if="question.result.explanation" class="text-xs leading-5 text-ink-600">
            <InlineText :text="question.result.explanation" />
          </p>
          <p v-else-if="question.result.feedback" class="text-xs leading-5 text-ink-600">
            <InlineText :text="question.result.feedback" />
          </p>
          <div v-if="question.canPractise" class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              type="button"
              class="inline-flex min-h-11 items-center gap-1.5 rounded-[6px] border border-ink-300 bg-paper px-3 text-xs font-medium text-ink-900 hover:border-brand-300 hover:bg-brand-50 disabled:opacity-60 md:min-h-8"
              :disabled="Boolean(answeringId)"
              @click="practisingId = question.id"
            >
              <svg viewBox="0 0 24 24" class="size-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4" /></svg>
              Try again
            </button>
            <span class="text-xs leading-5 text-ink-500">The right answer shows once you find it.</span>
          </div>
        </div>
      </li>
    </ol>
  </section>
</template>
