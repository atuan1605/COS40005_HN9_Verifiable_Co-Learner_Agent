<script setup lang="ts">
import { editorObservationSeconds, observeEditor, type EditorCounts } from '~/workspace/editor-observation'
import { scorePracticeWindow, type PracticeMlResult } from '~/workspace/ml-models'

const props = defineProps<{
  active: boolean
  alreadySubmitted: boolean
  submitting: boolean
}>()

const remaining = ref<number | null>(null)
const result = ref<PracticeMlResult | null>(null)
const scoring = ref(false)
const notice = ref('')
let observation: ReturnType<typeof observeEditor> | null = null
let timer: ReturnType<typeof setInterval> | undefined
let generation = 0

function stopObservation() {
  clearInterval(timer)
  timer = undefined
  observation = null
  remaining.value = null
}

function reset() {
  generation += 1
  stopObservation()
  result.value = null
  scoring.value = false
  notice.value = ''
}

function start() {
  if (!props.active || document.hidden) return
  reset()
  observation = observeEditor(performance.now())
  remaining.value = editorObservationSeconds
  timer = setInterval(() => { void updateObservation() }, 250)
}

function record(counts: EditorCounts) {
  if (props.active && !document.hidden) observation?.record(performance.now(), counts)
}

async function updateObservation() {
  if (!observation) return
  if (document.hidden || !props.active) {
    reset()
    return
  }
  const now = performance.now()
  const bins = observation.completedWindow(now)
  if (!bins) {
    remaining.value = observation.secondsRemaining(now)
    return
  }
  stopObservation()
  const current = generation
  scoring.value = true
  try {
    const scored = await scorePracticeWindow(bins, props.alreadySubmitted || props.submitting)
    if (current === generation) result.value = scored
  }
  catch {
    if (current === generation) notice.value = 'Model scores are unavailable. Start a new observation to try again.'
  }
  finally {
    if (current === generation) scoring.value = false
  }
}

function visibilityChanged() {
  if (!document.hidden) return
  const wasObserving = remaining.value !== null
  reset()
  if (wasObserving) notice.value = 'Observation stopped when you left this tab. Start again when ready.'
}

watch(() => props.active, (active) => {
  if (!active) reset()
}, { flush: 'sync' })

onMounted(() => document.addEventListener('visibilitychange', visibilityChanged))
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', visibilityChanged)
  reset()
})

defineExpose({ record })
</script>

<template>
  <section aria-label="Experimental practice signals" class="rounded-lg border border-ink-200 bg-ink-50 px-4 py-3 text-sm">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="font-semibold text-ink-800">Experimental practice signals</h3>
      <button
        v-if="remaining === null"
        type="button"
        class="rounded bg-accent px-3 py-1.5 text-xs font-medium text-on-accent hover:bg-accent-hover disabled:opacity-60 max-md:min-h-11"
        :disabled="scoring"
        @click="start"
      >
        {{ result ? 'Observe again' : 'Observe for 2 minutes' }}
      </button>
      <button
        v-else
        type="button"
        class="rounded border border-ink-300 bg-paper px-3 py-1.5 text-xs font-medium text-ink-800 hover:bg-ink-100 max-md:min-h-11"
        @click="reset"
      >
        Stop observation
      </button>
    </div>
    <p class="mt-1 text-xs text-ink-600">Only counts of edits, corrections and pastes are used for these scores. They stay in this tab.</p>
    <p v-if="remaining !== null" class="mt-2 tabular-nums text-ink-700">{{ remaining }} seconds remaining</p>
    <div role="status" class="text-ink-700">
      <p v-if="scoring" class="mt-2">Scoring this observation…</p>
      <p v-else-if="notice" class="mt-2">{{ notice }}</p>
      <dl v-else-if="result" class="mt-3 grid gap-2 sm:grid-cols-2">
        <div>
          <dt class="font-medium">Editor activity</dt>
          <dd>
            {{ result.activity.positive ? 'Editing pattern' : 'Other activity pattern' }}.
            Model score {{ result.activity.score.toFixed(2) }}.
          </dd>
          <dd class="text-xs text-ink-600">Quiet editing can include reading or planning.</dd>
        </div>
        <div>
          <dt class="font-medium">First submission in the next 10 minutes</dt>
          <dd v-if="alreadySubmitted">This exercise already has a recorded submission.</dd>
          <dd v-else-if="submitting">An assessment is in progress.</dd>
          <dd v-else-if="result.forecast">
            {{ result.forecast.positive ? 'Model forecasts a first submission' : 'Model forecasts no first submission' }}.
            Model score {{ result.forecast.score.toFixed(2) }}.
          </dd>
          <dd v-else>Forecast unavailable for this observation.</dd>
        </div>
      </dl>
    </div>
  </section>
</template>
