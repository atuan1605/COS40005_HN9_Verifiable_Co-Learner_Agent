<script setup lang="ts">
import type { QuizQuestionView, QuizSelection } from '#shared/turn'
import { quizCheck, quizProgress, quizProgressText } from '~/workspace/quiz-progress'
import BusySpinner from '../BusySpinner.vue'
import InlineText from './InlineText.vue'

const props = defineProps<{
  questions: readonly QuizQuestionView[]
  // The question whose answer is being marked, if any. While one is marked, no
  // other choice can be picked: the answer replaces the whole workspace.
  answeringId?: string
  // The choice being marked.
  answeringChoice?: number
  // A question to open the quiz at, as a step of today's plan asks.
  targetId?: string
}>()

const emit = defineEmits<{
  answer: [answer: QuizSelection]
  targetShown: []
}>()

const letters = ['A', 'B', 'C', 'D']

// The quiz starts collapsed and is not remembered: every visit to the module
// starts closed again. Its header says how far the student is, so they need not open it to know.
const open = ref(false)
const practisingId = ref<string | null>(null)
// Answering takes two steps: choosing only selects, Check answer records. A stray
// tap while scrolling therefore records nothing, and the choice can be changed.
const chosen = ref<Record<string, number>>({})
const progress = computed(() => quizProgressText(quizProgress(props.questions)))
const toneClass = { plain: '', right: 'font-medium text-emerald-700', retry: 'font-medium text-rose-700' } as const

const list = ref<HTMLElement | null>(null)
watch(() => props.targetId, async (targetId) => {
  const index = props.questions.findIndex(question => question.id === targetId)
  if (index < 0) return
  open.value = true
  await nextTick()
  list.value?.children[index]?.scrollIntoView({ block: 'nearest' })
  emit('targetShown')
}, { immediate: true, flush: 'post' })

watch(() => props.answeringId, (answeringId, previous) => {
  if (answeringId || !previous) return
  if (previous === practisingId.value) practisingId.value = null
  delete chosen.value[previous]
})

function retry(question: QuizQuestionView) {
  delete chosen.value[question.id]
  practisingId.value = question.id
}

function cancelRetry(question: QuizQuestionView) {
  delete chosen.value[question.id]
  practisingId.value = null
}

// A question locks once answered. One answered wrongly can be tried again until
// it is right; each try counts toward mastery, and the correct choice and the
// explanation show only once the student has chosen it. Retrying is a mode, so it
// shows as a banner with a way out, and the last wrong pick stays marked.
function locked(question: QuizQuestionView): boolean {
  return Boolean(props.answeringId) || (question.result !== null && practisingId.value !== question.id)
}

function pick(question: QuizQuestionView, choice: number) {
  if (locked(question)) return
  chosen.value[question.id] = choice
}

function selection(question: QuizQuestionView) {
  return quizCheck(question, chosen.value[question.id] ?? null, practisingId.value === question.id)
}

function check(question: QuizQuestionView) {
  const answer = selection(question)
  if (!answer || props.answeringId) return
  emit('answer', answer)
}

function checking(question: QuizQuestionView): boolean {
  return props.answeringId === question.id
}

function isChosen(question: QuizQuestionView, choice: number): boolean {
  if (checking(question)) return props.answeringChoice === choice
  if (locked(question)) return practisingId.value !== question.id && question.result?.choice === choice
  return chosen.value[question.id] === choice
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
  if (isChosen(question, choice)) return `border-brand-500 bg-brand-50 text-ink-900 ring-1 ring-brand-500 ${props.answeringId ? 'cursor-wait' : ''}`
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

    <ol v-if="open" ref="list" class="flex flex-col gap-5">
      <li
        v-for="(question, index) in props.questions"
        :key="question.id"
        class="flex flex-col gap-2.5"
      >
        <p class="text-[13px] max-md:text-sm leading-5 font-medium text-ink-800">
          <span class="text-ink-400">{{ index + 1 }}.</span>{{ ' ' }}<InlineText :text="question.prompt" />
        </p>

        <div
          v-if="practisingId === question.id"
          class="flex items-center justify-between gap-2 rounded-[6px] border border-brand-200 bg-brand-50 px-3 py-1.5"
          role="status"
        >
          <p class="text-xs max-md:text-sm leading-5 text-brand-800">
            <span class="font-semibold">Retrying.</span> Choose another answer, then check it. This try counts toward mastery.
          </p>
          <button
            type="button"
            class="min-h-11 shrink-0 px-1 text-xs font-medium text-ink-600 hover:text-ink-900 md:min-h-7"
            :disabled="Boolean(answeringId)"
            @click="cancelRetry(question)"
          >
            Cancel
          </button>
        </div>

        <div class="flex flex-col gap-1.5" role="radiogroup" :aria-label="`Answers to question ${index + 1}`">
          <button
            v-for="(choice, choiceIndex) in question.choices"
            :key="choiceIndex"
            type="button"
            role="radio"
            class="flex min-h-11 items-start gap-2 rounded-[6px] border px-3 py-2.5 md:min-h-0 md:py-2 text-left text-[13px] max-md:text-sm leading-5 transition-[color,background-color,border-color,transform] duration-100 motion-reduce:transition-none"
            :class="choiceClass(question, choiceIndex)"
            :aria-checked="isChosen(question, choiceIndex)"
            :disabled="locked(question)"
            @click="pick(question, choiceIndex)"
          >
            <span
              class="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border"
              :class="isChosen(question, choiceIndex) ? 'border-brand-600' : 'border-ink-300'"
              aria-hidden="true"
            ><span v-if="isChosen(question, choiceIndex)" class="size-2 rounded-full bg-brand-600" /></span>
            <span class="font-mono text-[11px] max-md:text-xs leading-5 text-ink-400">{{ letters[choiceIndex] }}</span>
            <span class="min-w-0 flex-1"><InlineText :text="choice" /></span>
            <span
              v-if="lastWrong(question, choiceIndex)"
              class="mt-0.5 shrink-0 rounded-full bg-rose-50 px-2 text-[11px] max-md:text-xs leading-4 font-medium text-rose-700"
            >Your last pick</span>
          </button>
        </div>

        <div v-if="!locked(question) || checking(question)" class="flex items-center gap-3">
          <button
            type="button"
            class="inline-flex min-h-11 items-center gap-2 rounded-[6px] bg-accent px-4 text-sm font-medium text-on-accent hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60 md:min-h-9"
            :disabled="!selection(question) || Boolean(answeringId)"
            :aria-busy="checking(question) ? true : undefined"
            @click="check(question)"
          >
            <BusySpinner v-if="checking(question)" />
            {{ checking(question) ? 'Checking…' : 'Check answer' }}
          </button>
          <span v-if="!selection(question) && !checking(question)" class="text-xs leading-5 text-ink-500">Choose an answer first.</span>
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
          <p v-if="question.result.explanation" class="text-xs max-md:text-sm leading-5 text-ink-600">
            <InlineText :text="question.result.explanation" />
          </p>
          <p v-else-if="question.result.feedback" class="text-xs max-md:text-sm leading-5 text-ink-600">
            <InlineText :text="question.result.feedback" />
          </p>
          <div v-if="question.canPractise" class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              type="button"
              class="inline-flex min-h-11 items-center gap-1.5 rounded-[6px] border border-ink-300 bg-paper px-3 text-xs font-medium text-ink-900 hover:border-brand-300 hover:bg-brand-50 disabled:opacity-60 md:min-h-8"
              :disabled="Boolean(answeringId)"
              @click="retry(question)"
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
