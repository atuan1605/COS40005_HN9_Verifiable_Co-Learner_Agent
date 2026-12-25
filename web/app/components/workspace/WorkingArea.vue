<script setup lang="ts">
import type { DailyPlanStepView, DailyPlanView, FinishedRun, PracticeTestResult, QuizSelection, RunOutput, WorkingAreaView } from '#shared/turn'
import type { EditorSnapshot } from '~/drafts/editor-snapshot'
import DailyPlanPanel from './DailyPlanPanel.vue'
import LoadingShapes from '../LoadingShapes.vue'
import MaterialBlocks from './MaterialBlocks.vue'
import PracticePanel from './PracticePanel.vue'
import QuizPanel from './QuizPanel.vue'

const props = defineProps<{
  area: WorkingAreaView
  // Today's plan, the same in every module.
  dailyPlan: DailyPlanView
  dailyPlanFailed?: boolean
  // The quiz question a plan step opened, until the quiz has shown it.
  quizTarget?: string
  mode: 'learn' | 'practice'
  studentId: string
  selecting: boolean
  selectError: string
  pendingModuleName?: string
  submitting: boolean
  submissionProgress?: string
  // The quiz answer being marked, if any.
  answering?: { questionId: string, choice: number } | null
  // The exercise being opened, if any.
  selectingExerciseId?: string
  passedExerciseIds?: readonly string[]
  // The student's editor observation choice (ADR 0022).
  editorObservation: boolean
  floating?: boolean
  expanded?: boolean
  // False while a phone shows another panel in its place.
  shown?: boolean
}>()

const emit = defineEmits<{
  selectExercise: [exerciseId: string]
  draft: [code: string]
  snapshot: [snapshot: EditorSnapshot]
  run: [result: RunOutput | null]
  runFinished: [run: FinishedRun]
  pasted: [characters: number]
  active: []
  running: [running: boolean]
  submit: [submission: { code: string, results: PracticeTestResult[] }]
  quizAnswer: [answer: QuizSelection]
  openStep: [step: DailyPlanStepView]
  retryPlan: []
  quizTargetShown: []
  'update:mode': [mode: 'learn' | 'practice']
  'update:expanded': [expanded: boolean]
}>()

const bodyShown = computed(() => !props.floating || props.expanded !== false)
const pendingName = computed(() => props.pendingModuleName ?? '')

function toggleExpanded() {
  emit('update:expanded', props.expanded === false)
}

const practiceOpened = ref(false)
// The floating variant only displays Learn.
const shownMode = computed(() => props.floating ? 'learn' : props.mode)

function choose(next: 'learn' | 'practice') {
  if (next === 'practice') practiceOpened.value = true
  emit('update:mode', next)
}

// The white thumb behind the selected mode is one element that slides between
// the two equal-width cells, so the buttons only change their text colour.
function modeClass(selected: boolean): string {
  const shape = 'relative rounded px-4 py-1.5 text-sm/5 font-medium transition-colors duration-200 max-md:inline-flex max-md:min-h-11 max-md:min-w-11 max-md:items-center max-md:justify-center'
  return selected
    ? `${shape} text-ink-900`
    : `${shape} text-ink-500 hover:text-ink-700`
}

// Each panel slides in from its side of the toggle (Learn from the left,
// Practice from the right); the outgoing one leaves at once, so the two never
// share the scroll area, whose overflow-x-hidden clips the slide.
// When the whole area slides in on a phone (coming back from Chat), the mode
// it opens on doesn't slide again inside it: only a switch made while the area
// was already on screen slides the mode.
const shownBefore = ref(props.shown !== false)
watch(() => props.shown !== false, (shown) => {
  shownBefore.value = shown
}, { flush: 'post' })

const learnEnter = {
  enterActiveClass: 'transition duration-250 ease-out',
  enterFromClass: 'opacity-0 -translate-x-10',
}
const practiceEnter = {
  enterActiveClass: 'transition duration-250 ease-out',
  enterFromClass: 'opacity-0 translate-x-10',
}

// The next module starts at its top, not where the last one was scrolled to.
const scrollArea = ref<HTMLElement | null>(null)
function scrollToTop() {
  scrollArea.value?.scrollTo({ top: 0 })
}
defineExpose({ scrollToTop })

watch(() => props.mode, (mode) => {
  if (mode === 'practice') practiceOpened.value = true
}, { immediate: true })
</script>

<template>
  <section
    class="flex min-h-0 min-w-0 flex-col bg-paper"
    :class="[
      floating ? 'md:max-lg:border-r md:max-lg:border-ink-200' : 'border-r border-ink-200',
      floating && expanded === false ? 'h-full lg:h-auto' : 'h-full',
    ]"
    aria-label="Working area"
    :aria-busy="pendingName.length > 0"
  >
    <header
      class="shrink-0 overflow-hidden border-b border-ink-200 bg-paper px-4 py-3 [scrollbar-gutter:stable_both-edges] md:px-8"
      :class="floating ? 'md:py-4' : 'max-md:sr-only md:flex md:min-h-14 md:items-center md:py-0'"
    >
      <div class="mx-auto flex w-full max-w-[656px] flex-wrap items-center justify-between gap-3 md:gap-4">
      <div class="flex min-w-0 flex-1 flex-col gap-0.5 max-md:basis-full">
        <p v-if="floating" class="hidden items-center gap-2 font-mono text-[11px] leading-[16.5px] tracking-[0.55px] text-ink-400 uppercase lg:flex">
          <span
            class="hidden rounded-[4px] bg-ink-100 px-1.5 py-0.5 font-sans text-[10px] leading-[15px] font-medium tracking-[0.25px] text-ink-600 lg:inline"
          >ACTIVE</span>
        </p>
        <h1
          class="text-lg font-semibold tracking-tight text-ink-900"
          :title="pendingName || area.moduleName"
        >
          <span class="block" :class="floating ? '' : 'md:truncate'">{{ pendingName || area.moduleName }}</span>
        </h1>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <div
          v-if="!floating"
          class="relative grid grid-cols-2 rounded-md bg-ink-100 p-1"
          role="group"
          aria-label="Working area mode"
        >
          <span
            aria-hidden="true"
            class="pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded bg-paper shadow-[0_1px_2px_rgba(15,23,42,0.08),0_0_0_1px_rgba(15,23,42,0.04)] transition-transform duration-200 ease-out"
            :class="shownMode === 'practice' ? 'translate-x-full' : 'translate-x-0'"
          />
          <button
            type="button"
            :class="modeClass(shownMode === 'learn')"
            :aria-pressed="shownMode === 'learn'"
            @click="choose('learn')"
          >
            Learn
          </button>
          <button
            v-if="!floating"
            type="button"
            :class="modeClass(mode === 'practice')"
            :aria-pressed="mode === 'practice'"
            @click="choose('practice')"
          >
            Practice
          </button>
        </div>
        <button
          v-if="floating"
          type="button"
          class="hidden rounded-[4px] p-1 hover:bg-ink-100 lg:block"
          :aria-expanded="expanded !== false"
          :aria-label="bodyShown ? 'Collapse working area' : 'Expand working area'"
          @click="toggleExpanded"
        >
          <img
            src="/roadmap-canvas-collapse.svg"
            alt=""
            width="16"
            height="16"
          >
        </button>
      </div>
      </div>
    </header>

    <div
      ref="scrollArea"
      class="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable_both-edges] flex flex-col"
      :class="floating && expanded === false ? 'lg:hidden' : ''"
    >
      <!-- Changing module: the open module fades out, the loading state holds
           while the new one is fetched, then the new module rises in. A module
           already cached skips straight from the old one to the new. -->
      <Transition name="module-swap" mode="out-in" @before-enter="scrollToTop">
        <div
          v-if="pendingName"
          key="loading"
          class="mx-auto flex min-h-full w-full max-w-[720px] flex-col items-center justify-center px-4 py-6 md:p-8"
          role="status"
          aria-live="polite"
        >
          <LoadingShapes :label="`Opening ${pendingName}`" />
        </div>

        <!-- The module fills the panel, so Practice's editor can take the spare height.
             On a wider screen Practice also fits the panel exactly: its parts scroll inside. -->
        <div
          v-else
          :key="area.moduleId"
          class="flex grow flex-col"
          :class="shownMode === 'practice' ? 'md:min-h-0 md:basis-0' : ''"
        >
          <p
            v-if="selectError && shownMode === 'learn'"
            role="alert"
            class="mx-auto w-full max-w-[720px] px-4 pt-4 text-sm text-rose-600 md:px-8"
          >
            {{ selectError }}
          </p>
          <Transition v-bind="learnEnter" :css="shownBefore">
          <article
            v-if="shownMode === 'learn'"
            class="mx-auto flex w-full min-w-0 max-w-[720px] flex-col gap-6 px-4 py-6 md:p-8"
          >
            <DailyPlanPanel
              v-if="!floating"
              :plan="dailyPlan"
              :failed="dailyPlanFailed === true"
              @open="emit('openStep', $event)"
              @retry="emit('retryPlan')"
            />

            <MaterialBlocks :blocks="area.materials" askable />

            <p v-if="answering && submissionProgress" role="status" class="text-sm text-ink-600 md:hidden">
              {{ submissionProgress }}
            </p>
            <QuizPanel
              v-if="!floating && area.quiz.length > 0"
              :questions="area.quiz"
              :answering-id="answering?.questionId"
              :answering-choice="answering?.choice"
              :target-id="quizTarget"
              @target-shown="emit('quizTargetShown')"
              @answer="emit('quizAnswer', $event)"
            />
          </article>
          </Transition>

          <Transition v-bind="practiceEnter" :css="shownBefore">
          <div
            v-if="practiceOpened && studentId"
            v-show="shownMode === 'practice'"
            class="mx-auto flex w-full max-w-[720px] grow flex-col px-4 py-6 max-md:pt-1 max-md:pb-0 md:min-h-0 md:basis-0 md:px-8 md:py-6"
          >
            <p v-if="submissionProgress" role="status" class="mb-3 text-sm text-ink-600 md:hidden">
              {{ submissionProgress }}
            </p>
            <PracticePanel
              :key="area.moduleId"
              :module-id="area.moduleId"
              :exercise="area.exercise"
              :exercises="area.exercises"
              :student-id="studentId"
              :active="shownMode === 'practice'"
              :selecting="selecting"
              :selecting-exercise-id="selectingExerciseId"
              :passed-exercise-ids="passedExerciseIds"
              :select-error="selectError"
              :submitting="submitting"
              :editor-observation="editorObservation"
              @select-exercise="emit('selectExercise', $event)"
              @draft="emit('draft', $event)"
              @snapshot="emit('snapshot', $event)"
              @run="emit('run', $event)"
              @run-finished="emit('runFinished', $event)"
              @pasted="emit('pasted', $event)"
              @active="emit('active')"
              @running="emit('running', $event)"
              @submit="emit('submit', $event)"
            />
          </div>
          </Transition>
        </div>
      </Transition>
    </div>
  </section>
</template>
