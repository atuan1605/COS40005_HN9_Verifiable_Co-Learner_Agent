<script setup lang="ts">
import type { QuizQuestionView, QuizSelection } from '#shared/turn'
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
// starts closed again.
const open = ref(false)
const practisingId = ref<string | null>(null)

watch(() => props.answeringId, (answeringId, previous) => {
  if (!answeringId && previous === practisingId.value) practisingId.value = null
})

// A question locks once answered. One answered wrongly can be tried again until
// it is right; each try counts toward mastery, and the correct choice and the
// explanation show only once the student has chosen it.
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

function choiceState(question: QuizQuestionView, choice: number): 'idle' | 'correct' | 'wrong' {
  const result = question.result
  if (!result || practisingId.value === question.id) return 'idle'
  if (result.correctIndex !== null && choice === result.correctIndex) return 'correct'
  if (choice === result.choice) return result.correct ? 'correct' : 'wrong'
  return 'idle'
}

function choiceClass(state: 'idle' | 'correct' | 'wrong', answered: boolean, waiting: boolean): string {
  if (state === 'correct') return 'cursor-not-allowed border-emerald-300 bg-emerald-50 text-emerald-900'
  if (state === 'wrong') return 'cursor-not-allowed border-rose-300 bg-rose-50 text-rose-900'
  if (answered) return 'cursor-not-allowed border-ink-200 bg-ink-50 text-ink-500'
  if (waiting) return 'cursor-wait border-ink-200 bg-paper text-ink-700'
  return 'border-ink-200 bg-paper text-ink-700 hover:border-brand-300 hover:bg-brand-50'
}
</script>

<template>
  <section
    class="flex flex-col gap-4 rounded-[8px] border border-ink-200 bg-ink-50/70 px-4 py-4 md:px-5"
    aria-label="Module quiz"
  >
    <div class="flex items-start justify-between gap-3">
      <div class="flex flex-col gap-1">
        <h3 class="text-sm leading-5 font-semibold text-ink-900">
          Test your knowledge
        </h3>
        <p class="text-xs leading-5 text-ink-500">
          A wrong answer can be tried again until it is right. Every try counts toward mastery.
        </p>
      </div>
      <button
        type="button"
        class="min-h-11 shrink-0 rounded-[6px] border border-ink-300 bg-paper px-3 text-xs font-medium text-ink-900 hover:bg-ink-50 md:min-h-8"
        :aria-expanded="open"
        @click="open = !open"
      >
        {{ open ? 'Hide quiz' : 'Show quiz' }}
      </button>
    </div>

    <ol v-if="open" class="flex flex-col gap-5">
      <li
        v-for="(question, index) in props.questions"
        :key="question.id"
        class="flex flex-col gap-2.5"
      >
        <p class="text-[13px] leading-5 font-medium text-ink-800">
          <span class="text-ink-400">{{ index + 1 }}.</span>{{ ' ' }}<InlineText :text="question.prompt" />
        </p>
        <div class="flex flex-col gap-1.5">
          <button
            v-for="(choice, choiceIndex) in question.choices"
            :key="choiceIndex"
            type="button"
            class="flex items-start gap-2 rounded-[6px] border px-3 py-2 text-left text-[13px] leading-5 transition-colors"
            :class="choiceClass(choiceState(question, choiceIndex), question.result !== null && practisingId !== question.id, Boolean(answeringId))"
            :aria-pressed="practisingId === question.id ? undefined : question.result?.choice === choiceIndex"
            :aria-busy="marking(question, choiceIndex) ? true : undefined"
            :disabled="locked(question)"
            @click="pick(question, choiceIndex)"
          >
            <span class="font-mono text-[11px] leading-5 text-ink-400">{{ letters[choiceIndex] }}</span>
            <span class="min-w-0 flex-1"><InlineText :text="choice" /></span>
            <span
              v-if="marking(question, choiceIndex)"
              class="mt-1 text-brand-600"
            ><BusySpinner /></span>
          </button>
        </div>
        <div
          v-if="question.result && practisingId !== question.id"
          class="flex flex-col gap-1 rounded-[6px] border border-ink-200 bg-paper px-3 py-2"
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
          <button
            v-if="question.canPractise"
            type="button"
            class="min-h-11 self-start text-xs font-medium text-brand-700 underline underline-offset-2 md:min-h-8"
            :disabled="Boolean(answeringId)"
            @click="practisingId = question.id"
          >
            Try again
          </button>
        </div>
      </li>
    </ol>
  </section>
</template>
