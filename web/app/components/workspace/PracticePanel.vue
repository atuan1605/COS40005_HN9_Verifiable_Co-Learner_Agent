<script setup lang="ts">
import type { CurrentExercise, ExerciseChoice, FinishedRun, PracticeTestResult } from '#shared/turn'
import { createDraftStore, draftAfterSwitch } from '~/drafts/store'
import { snapshotDue, snapshotPauseMs, type EditorSnapshot, type SnapshotMemory } from '~/drafts/editor-snapshot'
import { RunStopped, type PythonRunner, type RunResult, type TestReport } from '~/python/runner'
import BusySpinner from '../BusySpinner.vue'
import LoadingShapes from '../LoadingShapes.vue'
import InlineText from './InlineText.vue'
import PythonEditor from './PythonEditor.vue'
import { phoneMediaQuery } from '~/workspace/phone-panel'
import { tabAfterKey } from '~/workspace/panel-tabs'
import { checkHeadline, practiceViewAfter, practiceViews, resultMark, type PracticeView } from '~/workspace/practice-view'

const props = defineProps<{
  moduleId: string
  exercise: CurrentExercise
  exercises: readonly ExerciseChoice[]
  studentId: string
  active: boolean
  selecting: boolean
  // The exercise being opened, shown with a spinner on its chip.
  selectingExerciseId?: string
  // The exercises with a verified pass, ticked in the picker. They stay open to
  // practise again.
  passedExerciseIds?: readonly string[]
  selectError: string
  submitting: boolean
  // The student's editor observation choice (ADR 0022). Off sends nothing.
  editorObservation: boolean
}>()

const emit = defineEmits<{
  selectExercise: [exerciseId: string]
  draft: [code: string]
  snapshot: [snapshot: EditorSnapshot]
  run: [result: RunResult | null]
  runFinished: [run: FinishedRun]
  pasted: [characters: number]
  active: []
  running: [running: boolean]
  submit: [submission: { code: string, results: PracticeTestResult[] }]
}>()

const drafts = createDraftStore(localStorage, props.studentId)
const moduleId = props.moduleId
const draft = ref(drafts.read(props.exercise.id) ?? props.exercise.starterCode)
const status = ref<'idle' | 'loading' | 'running' | 'checking' | 'stopped' | 'failed'>('idle')
const outcome = ref<RunResult | null>(null)
// What the example calls gave on the last Run: the draft only defines a function, so
// without them Run would have nothing to show.
const examples = ref<TestReport | null>(null)
const submission = ref<TestReport | null>(null)
const pythonReady = ref(false)
// Which button started the current run, so only that one shows a spinner.
const action = ref<'run' | 'submit'>('run')
// The submission turn ends when the parent stops submitting; a later message
// turn must not spin the Submit button.
watch(() => props.submitting, (submitting) => {
  if (!submitting && !busy.value) action.value = 'run'
})
const busy = computed(() => status.value === 'loading' || status.value === 'running' || status.value === 'checking')
watch(busy, isBusy => emit('running', isBusy))

let runner: PythonRunner | null = null
let alive = true
let restoring = false
let runGeneration = 0

watch(draft, (code) => {
  if (restoring) return
  drafts.write(props.exercise.id, code)
}, { flush: 'sync' })

watch(draft, code => emit('draft', code), { immediate: true })

// An Editor snapshot is offered only after a pause, only for changed code and at
// most once every thirty seconds per exercise (ADR 0022). The pure decision keeps
// the rules; this only owns the timer.
const snapshotMemory: SnapshotMemory = { sentAt: {}, hash: {} }
let editedAt = Date.now()
let snapshotTimer: ReturnType<typeof setTimeout> | undefined

function stopSnapshotTimer() {
  if (snapshotTimer === undefined) return
  clearTimeout(snapshotTimer)
  snapshotTimer = undefined
}

function scheduleSnapshot(delayMs: number) {
  stopSnapshotTimer()
  snapshotTimer = setTimeout(considerSnapshot, Math.max(0, delayMs))
}

function considerSnapshot() {
  snapshotTimer = undefined
  if (!props.editorObservation) return
  const decision = snapshotDue({
    enabled: true,
    now: Date.now(),
    exerciseId: props.exercise.id,
    editedAt,
    code: draft.value,
    starterCode: props.exercise.starterCode,
    memory: snapshotMemory,
  })
  if (!decision.send) {
    if (decision.retryInMs !== undefined) scheduleSnapshot(decision.retryInMs)
    return
  }
  snapshotMemory.sentAt[props.exercise.id] = Date.now()
  snapshotMemory.hash[props.exercise.id] = decision.hash
  emit('snapshot', { moduleId: props.moduleId, exerciseId: props.exercise.id, hash: decision.hash })
}

watch(draft, () => {
  stopSnapshotTimer()
  if (restoring) return
  // Tracked even while observation is off, so switching it on waits for the pause.
  editedAt = Date.now()
  if (!props.editorObservation) return
  scheduleSnapshot(snapshotPauseMs)
}, { flush: 'sync' })

watch(() => props.editorObservation, (on) => {
  if (!on) {
    stopSnapshotTimer()
    return
  }
  scheduleSnapshot(snapshotPauseMs - (Date.now() - editedAt))
})
watch(outcome, result => emit('run', result))

// On a phone Practice shows one view at a time: Problem, Code or Result.
// A wider screen ignores the choice and shows all three stacked.
const view = ref<PracticeView>('problem')
// The newest report shows first, so a scrolled Result box goes back to its top.
const resultBox = ref<HTMLElement | null>(null)
watch([outcome, submission], () => {
  if (resultBox.value) resultBox.value.scrollTop = 0
})
// On a wider screen the statement folds away to leave the editor more room.
const statementOpen = ref(true)
const isPhone = ref(false)
let phoneMedia: MediaQueryList | undefined
function syncPhone() {
  isPhone.value = phoneMedia?.matches ?? false
}
onMounted(() => {
  phoneMedia = window.matchMedia(phoneMediaQuery)
  syncPhone()
  phoneMedia.addEventListener('change', syncPhone)
})
onBeforeUnmount(() => phoneMedia?.removeEventListener('change', syncPhone))
const viewTabs = ref<HTMLElement | null>(null)

function viewClass(id: PracticeView): string {
  return view.value === id ? '' : 'max-md:hidden'
}

function onViewKey(event: KeyboardEvent) {
  const index = practiceViews.findIndex(tab => tab.id === view.value)
  const next = tabAfterKey(event.key, index, practiceViews.length)
  if (next === null) return
  event.preventDefault()
  const tab = practiceViews[next]!
  view.value = tab.id
  viewTabs.value?.querySelector<HTMLElement>(`#practice-tab-${tab.id}`)?.focus()
}

// The Result tab's dot follows whichever of Run or Submit went last.
// Which of Run or Submit reported last; unlike `action` it outlives the submission turn.
const lastReport = ref<'run' | 'submit'>('run')
const mark = computed(() => lastReport.value === 'submit'
  ? resultMark({ testsPassed: submission.value?.results.map(test => test.passed) })
  : resultMark({ ranWithError: outcome.value ? Boolean(outcome.value.error) : undefined }))
const headline = computed(() => submission.value ? checkHeadline(submission.value.results.map(test => test.passed)) : '')

function practiceRunInProgress(): boolean {
  return action.value === 'run' && (status.value === 'loading' || status.value === 'running')
}

function pythonErrorKind(message: string): string | null {
  const name = message.split(':')[0] ?? ''
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : null
}

function finishRun(
  exerciseId: string,
  outcome: FinishedRun['outcome'],
  errorType: string | null = null,
  errorMessage?: string,
) {
  emit('runFinished', { moduleId, exerciseId, outcome, errorType, errorMessage })
}

watch(() => props.exercise.id, (next, previous) => {
  if (!previous || previous === next) return
  stopSnapshotTimer()
  editedAt = Date.now()
  const reportRun = practiceRunInProgress()
  if (busy.value) {
    runGeneration += 1
    pythonReady.value = false
    runner?.stop()
  }
  const restored = draftAfterSwitch(drafts, {
    leavingId: previous,
    leavingCode: draft.value,
    enteringId: next,
    enteringStarter: props.exercise.starterCode,
  })
  outcome.value = null
  examples.value = null
  submission.value = null
  status.value = 'idle'
  view.value = practiceViewAfter(view.value, 'exercise-switched')
  restoring = true
  if (draft.value !== restored) draft.value = restored
  restoring = false
  if (reportRun) finishRun(previous, 'stopped')
})

onBeforeUnmount(() => {
  alive = false
  stopSnapshotTimer()
  drafts.write(props.exercise.id, draft.value)
  const reportRun = practiceRunInProgress()
  runner?.stop()
  if (reportRun) finishRun(props.exercise.id, 'stopped')
})

function chooseExercise(exerciseId: string) {
  if (exerciseId === props.exercise.id || props.selecting) return
  emit('selectExercise', exerciseId)
}

async function onRun() {
  if (busy.value || props.submitting) return
  emit('active')
  action.value = 'run'
  view.value = practiceViewAfter(view.value, 'run-started')
  lastReport.value = 'run'
  const generation = ++runGeneration
  outcome.value = null
  examples.value = null
  status.value = pythonReady.value ? 'running' : 'loading'

  try {
    const { createPythonRunner } = await import('~/python/browser-runner')
    if (!alive || generation !== runGeneration) return
    runner ??= createPythonRunner()

    const handle = runner.run(draft.value)
    await handle.started
    if (!alive || generation !== runGeneration) return
    pythonReady.value = true
    status.value = 'running'
    const result = await handle.result
    if (!alive || generation !== runGeneration) return
    // A draft that does not run has no examples to show beside its error.
    const checked = result.error ? null : await runner.runTests(draft.value, props.exercise.tests).result
    if (!alive || generation !== runGeneration) return
    outcome.value = result
    examples.value = checked
    status.value = 'idle'
    finishRun(
      props.exercise.id,
      result.error ? 'error' : 'completed',
      result.error ? pythonErrorKind(result.error.message) : null,
      result.error?.message.slice(0, 1024),
    )
  }
  catch (error) {
    if (!alive || generation !== runGeneration) return
    outcome.value = null
    pythonReady.value = false
    const stopped = error instanceof RunStopped
    status.value = stopped ? 'stopped' : 'failed'
    if (stopped) finishRun(props.exercise.id, 'stopped')
    else {
      const observed = error instanceof Error ? error : null
      finishRun(props.exercise.id, 'failed', observed?.name ?? null, observed?.message.slice(0, 1024))
    }
  }
}

async function onSubmit() {
  if (busy.value || props.submitting) return
  emit('active')
  action.value = 'submit'
  view.value = practiceViewAfter(view.value, 'submit-started')
  lastReport.value = 'submit'
  const generation = ++runGeneration
  submission.value = null
  status.value = pythonReady.value ? 'checking' : 'loading'

  try {
    const { createPythonRunner } = await import('~/python/browser-runner')
    if (!alive || generation !== runGeneration) return
    runner ??= createPythonRunner()

    const handle = runner.runTests(draft.value, props.exercise.tests)
    await handle.started
    if (!alive || generation !== runGeneration) return
    pythonReady.value = true
    status.value = 'checking'
    const result = await handle.result
    if (!alive || generation !== runGeneration) return
    submission.value = result
    status.value = 'idle'
    emit('submit', { code: draft.value, results: result.results })
  }
  catch (error) {
    if (!alive || generation !== runGeneration) return
    submission.value = null
    pythonReady.value = false
    status.value = error instanceof RunStopped ? 'stopped' : 'failed'
  }
}

// The phone exercise picker steps through the exercises in course order.
const exerciseIndex = computed(() => props.exercises.findIndex(choice => choice.id === props.exercise.id))
function passed(exerciseId: string): boolean {
  return props.passedExerciseIds?.includes(exerciseId) ?? false
}
const exerciseItems = computed(() => props.exercises.map((choice, index) => ({
  label: `${index + 1}. ${choice.title}`,
  value: choice.id,
  icon: passed(choice.id) ? 'i-lucide-circle-check' : 'i-lucide-circle',
  ui: { itemLeadingIcon: passed(choice.id) ? 'text-emerald-600' : 'text-ink-300' },
})))
const openingTitle = computed(() => props.exercises.find(choice => choice.id === props.selectingExerciseId)?.title ?? '')

function stepExercise(step: -1 | 1) {
  const next = props.exercises[exerciseIndex.value + step]
  if (next) chooseExercise(next.id)
}

function chipClass(selected: boolean): string {
  const shape = 'rounded-[4px] px-3 py-1.5 text-center text-xs leading-4 font-medium disabled:cursor-not-allowed'
  return selected
    ? `${shape} border border-brand-200 bg-brand-50 text-brand-800 shadow-[0px_1px_1px_rgba(0,0,0,0.04)] disabled:border-brand-200 disabled:bg-brand-50 disabled:text-brand-800`
    : `${shape} border border-ink-200 bg-paper text-ink-600 hover:border-ink-300 hover:text-ink-900 disabled:border-ink-200 disabled:bg-paper disabled:text-ink-600`
}

function onStop() {
  emit('active')
  const reportRun = practiceRunInProgress()
  runGeneration += 1
  pythonReady.value = false
  outcome.value = null
  examples.value = null
  status.value = 'stopped'
  runner?.stop()
  if (reportRun) finishRun(props.exercise.id, 'stopped')
}
</script>

<template>
  <div
    class="flex flex-col gap-4 max-md:grow max-md:gap-0 md:min-h-0 md:flex-1"
    :aria-busy="busy"
  >
    <!-- On phones Practice reads like a coding site: one view at a time, chosen here. -->
    <div
      ref="viewTabs"
      class="sticky top-0 z-10 bg-paper pt-2 pb-2 md:hidden"
    >
      <div
        class="grid grid-cols-3 rounded-md bg-ink-100 p-1"
        role="tablist"
        aria-label="Practice views"
        @keydown="onViewKey"
      >
        <button
          v-for="tab in practiceViews"
          :id="`practice-tab-${tab.id}`"
          :key="tab.id"
          type="button"
          role="tab"
          :aria-selected="view === tab.id"
          :aria-controls="`practice-view-${tab.id}`"
          :tabindex="view === tab.id ? 0 : -1"
          class="inline-flex min-h-10 items-center justify-center gap-1.5 rounded text-sm font-medium transition-colors"
          :class="view === tab.id ? 'bg-paper text-ink-900 shadow-[0_1px_2px_rgba(15,23,42,0.08),0_0_0_1px_rgba(15,23,42,0.04)]' : 'text-ink-600 hover:text-ink-900'"
          @click="view = tab.id"
        >
          {{ tab.name }}
          <template v-if="tab.id === 'result'">
            <BusySpinner v-if="busy" />
            <span
              v-else-if="mark !== 'none'"
              class="size-2 rounded-full"
              :class="mark === 'passed' ? 'bg-emerald-500' : 'bg-rose-500'"
              aria-hidden="true"
            />
            <span v-if="!busy && mark !== 'none'" class="sr-only">{{ mark === 'passed' ? '(passed)' : '(failed)' }}</span>
          </template>
        </button>
      </div>
    </div>

    <div
      id="practice-view-problem"
      class="flex flex-col gap-4 max-md:relative max-md:grow max-md:pt-2 max-md:pb-4 md:max-h-[40%] md:min-h-0 md:shrink-0"
      :class="viewClass('problem')"
      :role="isPhone ? 'tabpanel' : undefined"
      :aria-labelledby="isPhone ? 'practice-tab-problem' : undefined"
    >
      <!-- A phone picks the exercise here, with the editor hidden, so the loading
           screen covers this view too. -->
      <div
        v-if="selectingExerciseId"
        class="page-loading absolute inset-0 z-[5] flex items-center justify-center bg-paper md:hidden"
        role="status"
      >
        <LoadingShapes :label="`Opening ${openingTitle}…`" />
      </div>
      <div class="flex flex-col gap-2">
        <!-- On phones one picker of fixed height holds any number of exercises,
             with previous and next beside it, in place of the wrapping chips. -->
        <div class="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] gap-2 md:hidden">
          <button
            type="button"
            class="inline-flex size-11 items-center justify-center rounded-md border border-ink-200 bg-paper text-ink-700 hover:border-ink-300 hover:text-ink-900 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Previous exercise"
            :disabled="selecting || exerciseIndex <= 0"
            @click="stepExercise(-1)"
          >
            <UIcon name="i-lucide-chevron-left" class="size-5" />
          </button>
          <USelect
            :model-value="exercise.id"
            :items="exerciseItems"
            aria-label="Exercise"
            color="neutral"
            size="lg"
            :loading="Boolean(selectingExerciseId)"
            trailing-icon="i-lucide-chevron-down"
            :disabled="selecting"
            :content="{ align: 'center', collisionPadding: 16 }"
            :ui="{ base: 'min-h-11 min-w-0 font-medium', content: 'max-h-80' }"
            class="w-full min-w-0"
            @update:model-value="chooseExercise(String($event))"
          />
          <button
            type="button"
            class="inline-flex size-11 items-center justify-center rounded-md border border-ink-200 bg-paper text-ink-700 hover:border-ink-300 hover:text-ink-900 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Next exercise"
            :disabled="selecting || exerciseIndex >= exercises.length - 1"
            @click="stepExercise(1)"
          >
            <UIcon name="i-lucide-chevron-right" class="size-5" />
          </button>
        </div>
        <p class="text-xs text-ink-500 md:hidden" aria-live="polite">
          {{ openingTitle ? `Opening ${openingTitle}…` : `Exercise ${exerciseIndex + 1} of ${exercises.length}` }}
          <span v-if="!openingTitle && passed(exercise.id)" class="ml-1 inline-flex items-center gap-1 align-bottom font-medium text-emerald-700">
            <UIcon name="i-lucide-circle-check" class="size-4" aria-hidden="true" />
            Done
          </span>
        </p>
        <div
          class="flex flex-wrap items-center gap-2 max-md:hidden"
          role="group"
          aria-label="Exercises"
        >
          <button
            v-for="choice in exercises"
            :key="choice.id"
            type="button"
            :class="chipClass(choice.id === exercise.id)"
            :aria-pressed="choice.id === exercise.id"
            :disabled="selecting"
            :aria-busy="selectingExerciseId === choice.id ? true : undefined"
            @click="chooseExercise(choice.id)"
          >
            <span class="inline-flex items-center gap-1.5">
              <template v-if="passed(choice.id)">
                <UIcon name="i-lucide-circle-check" class="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                <span class="sr-only">Done:</span>
              </template>
              {{ choice.title }}
              <BusySpinner v-if="selectingExerciseId === choice.id" />
            </span>
          </button>
        </div>
        <p
          v-if="selectError"
          class="text-sm text-error"
        >
          {{ selectError }}
        </p>
      </div>

      <section
        class="flex flex-col gap-1 rounded-[8px] border border-ink-200 bg-ink-50 px-4 py-3.5 md:min-h-0"
        aria-labelledby="exercise-statement"
      >
        <div class="flex items-center justify-between gap-3">
          <p
            id="exercise-statement"
            class="font-mono text-[11px] max-md:text-xs leading-[16.5px] text-ink-400 uppercase"
          >
            Problem statement
          </p>
          <!-- On a wider screen the statement can fold away to give the editor its room. -->
          <button
            type="button"
            class="-my-1 hidden items-center gap-1 rounded px-1.5 py-1 text-xs font-medium text-ink-600 hover:bg-ink-100 hover:text-ink-900 md:inline-flex"
            :aria-expanded="statementOpen"
            aria-controls="exercise-statement-text"
            @click="statementOpen = !statementOpen"
          >
            {{ statementOpen ? 'Hide' : 'Show' }}
            <UIcon :name="statementOpen ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="size-3.5" />
          </button>
        </div>
        <h2 class="text-base font-semibold text-ink-900 md:hidden">
          {{ exercise.title }}
        </h2>
        <!-- A long statement scrolls inside its box on a wider screen, so the editor stays in view. -->
        <p
          id="exercise-statement-text"
          class="text-[13px] max-md:text-sm leading-5 whitespace-pre-wrap break-words text-ink-700 md:min-h-0 md:overflow-y-auto"
          :class="statementOpen ? '' : 'md:hidden'"
        >
          <InlineText
            :text="exercise.statement"
            code-style="statement"
          />
        </p>
      </section>

      <button
        type="button"
        class="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-ink-200 bg-paper text-sm font-medium text-ink-800 hover:border-ink-300 md:hidden"
        @click="view = 'code'"
      >
        Write your code
        <span aria-hidden="true">→</span>
      </button>
    </div>

    <div
      id="practice-view-code"
      class="flex flex-col max-md:grow max-md:pt-1 max-md:pb-3 md:min-h-48 md:flex-1"
      :class="viewClass('code')"
      :role="isPhone ? 'tabpanel' : undefined"
      :aria-labelledby="isPhone ? 'practice-tab-code' : undefined"
    >
      <p class="text-xs leading-4 font-semibold text-ink-800 max-md:sr-only">
        Draft
      </p>
      <div class="relative isolate mt-2 grow overflow-hidden rounded-[8px] border border-ink-200 bg-paper shadow-[0px_1px_2px_0px_rgba(0,0,0,0.04)] max-md:mt-0 max-md:min-h-60 md:min-h-0">
        <PythonEditor
          :key="exercise.id"
          v-model="draft"
          :active="active && (!isPhone || view === 'code')"
          @pasted="emit('pasted', $event)"
        />
        <!-- The next exercise's loading screen covers the editor only. isolate
             above keeps its z-index inside the box, over CodeMirror's own layers. -->
        <div
          v-if="selectingExerciseId"
          class="page-loading absolute inset-0 z-[300] flex items-center justify-center bg-paper"
          role="status"
          data-exercise-loading
        >
          <LoadingShapes :label="`Opening ${openingTitle}…`" />
        </div>
      </div>
    </div>

    <div
      id="practice-view-result"
      ref="resultBox"
      class="flex flex-col max-md:pt-2 max-md:pb-4 md:order-last md:max-h-[40%] md:min-h-0 md:shrink-0 md:overflow-y-auto md:rounded-[8px] md:border md:border-ink-200 md:px-4 md:py-3"
      :class="[viewClass('result'), status === 'idle' && !outcome && !submission ? 'md:hidden' : '']"
      :role="isPhone ? 'tabpanel' : undefined"
      :aria-labelledby="isPhone ? 'practice-tab-result' : undefined"
      aria-live="polite"
    >
      <p
        v-if="status === 'idle' && !outcome && !submission"
        class="rounded-[8px] border border-dashed border-ink-200 px-4 py-6 text-center text-sm text-ink-500 md:hidden"
      >
        Run your code to see what it prints, or Submit it to check it against the tests.
      </p>
      <p
        v-if="status === 'loading'"
        class="text-sm"
      >
        Starting Python…
      </p>
      <p
        v-else-if="status === 'running'"
        class="text-sm"
      >
        Running…
      </p>
      <p
        v-else-if="status === 'checking'"
        class="text-sm"
      >
        Checking…
      </p>
      <p
        v-else-if="status === 'stopped'"
        class="text-sm"
      >
        Stopped.
      </p>
      <p
        v-else-if="status === 'failed'"
        class="text-sm"
      >
        Python could not be started. Try again.
      </p>

      <div
        v-if="outcome"
        class="space-y-3"
        :class="lastReport === 'submit' ? 'order-last mt-6' : ''"
      >
        <div v-if="examples">
          <h3 class="text-sm font-medium">
            Example cases
          </h3>
          <ol class="mt-1 space-y-2">
            <li
              v-for="(test, index) in examples.results"
              :key="test.name"
              class="rounded-md bg-elevated px-3 py-2 font-mono text-sm break-words"
            >
              <p>Input: {{ exercise.tests[index]?.expression }}</p>
              <p>Expected: {{ test.expected }}</p>
              <p :class="test.passed ? 'text-success' : 'text-error'">
                Output: {{ test.actual }} ({{ test.passed ? 'matches' : 'differs' }})
              </p>
            </li>
          </ol>
        </div>
        <div v-if="outcome.stdout">
          <h3 class="text-sm font-medium">
            Printed output
          </h3>
          <pre class="mt-1 overflow-x-auto whitespace-pre-wrap rounded-md bg-elevated px-3 py-2 font-mono text-sm">{{ outcome.stdout }}</pre>
        </div>
        <div v-if="outcome.stderr">
          <h3 class="text-sm font-medium">
            Error output
          </h3>
          <pre class="mt-1 overflow-x-auto whitespace-pre-wrap rounded-md bg-elevated px-3 py-2 font-mono text-sm">{{ outcome.stderr }}</pre>
        </div>
        <p
          v-if="outcome.error"
          class="text-sm font-medium text-error"
        >
          Line {{ outcome.error.line }}: {{ outcome.error.message }}
        </p>
      </div>

      <section
        v-if="submission"
        class="space-y-3"
        :class="outcome && lastReport !== 'submit' ? 'mt-6' : ''"
        aria-label="Practice check"
      >
        <div>
          <h3 class="text-sm font-medium">
            Practice check
          </h3>
          <p
            class="mt-1 text-base font-semibold"
            :class="submission.results.every(test => test.passed) ? 'text-success' : 'text-error'"
          >
            {{ headline }}
          </p>
          <p class="mt-1 text-sm">
            This is not recorded as evidence.
          </p>
        </div>
        <ol class="space-y-3">
          <li
            v-for="test in submission.results"
            :key="test.name"
          >
            <p
              class="text-sm font-medium"
              :class="test.passed ? 'text-success' : 'text-error'"
            >
              {{ test.passed ? 'Passed' : 'Failed' }}: {{ test.name }}
            </p>
            <p class="mt-1 text-sm">
              Expected: <span class="font-mono">{{ test.expected }}</span>
            </p>
            <p class="text-sm">
              Actual: <span class="font-mono">{{ test.actual }}</span>
            </p>
          </li>
        </ol>
      </section>
    </div>

    <!-- On phones Run and Submit stay pinned to the bottom on every view, as on coding sites. -->
    <div data-practice-actions class="flex shrink-0 gap-2 max-md:sticky max-md:bottom-0 max-md:z-10 max-md:-mx-4 max-md:mt-auto max-md:border-t max-md:border-ink-200 max-md:bg-paper/95 max-md:px-4 max-md:py-2 max-md:backdrop-blur max-md:*:flex-1 max-md:*:justify-center">
      <UButton
        label="Run"
        color="neutral"
        variant="outline"
        class="max-md:min-h-11 max-md:min-w-11"
        :disabled="busy || submitting"
        :loading="busy && action === 'run'"
        :aria-busy="busy && action === 'run'"
        @click="onRun"
      />
      <UButton
        label="Submit"
        color="primary"
        class="max-md:min-h-11 max-md:min-w-11"
        :disabled="busy || submitting"
        :loading="(busy || submitting) && action === 'submit'"
        :aria-busy="(busy || submitting) && action === 'submit'"
        @click="onSubmit"
      />
      <UButton
        v-if="busy"
        label="Stop"
        color="error"
        variant="outline"
        class="max-md:min-h-11 max-md:min-w-11"
        @click="onStop"
      />
    </div>
  </div>
</template>
