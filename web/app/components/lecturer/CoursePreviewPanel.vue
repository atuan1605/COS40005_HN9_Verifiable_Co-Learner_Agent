<script setup lang="ts">
import type { CoursePreviewModule } from '#shared/lecturer'
import type { CurrentExercise } from '#shared/turn'
import MaterialBlocks from '../workspace/MaterialBlocks.vue'
import PracticePanel from '../workspace/PracticePanel.vue'

// The Course editor's Preview of one module: its materials and exercises as a student meets them,
// with the quiz, the hint ladder and the tests' feedback marked Teacher only. The editor picks the
// module in its outline and builds it from the draft being edited, unsaved changes included.
// Nothing here is saved, and no agent takes part.
const props = defineProps<{ module: CoursePreviewModule }>()
const exerciseId = ref('')
watch(() => props.module.id, () => { exerciseId.value = '' })

const exercise = computed((): CurrentExercise | null =>
  props.module.exercises.find(item => item.id === exerciseId.value) ?? props.module.exercises[0] ?? null)
const exercisesWithTestFeedback = computed(() =>
  props.module.exercises.filter(item => item.tests.some(test => test.feedback)))

function choiceFeedbackOf(question: CoursePreviewModule['quiz'][number], index: number): string | undefined {
  return question.choiceFeedback?.[index as 0 | 1 | 2 | 3]
}
</script>

<template>
  <section class="flex flex-col gap-6 rounded-xl border border-default bg-default p-4 shadow-xs md:p-8" :aria-label="`Preview of ${module.name}`">
    <p v-if="!module.available" class="text-sm text-muted">
      This module has no content yet, so students see only its name on the roadmap.
    </p>
    <MaterialBlocks :blocks="module.materials" />
    <div v-if="module.quiz.length" class="flex flex-col gap-3">
      <h2 class="text-sm font-semibold">Quiz <span class="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">Lecturer only</span></h2>
      <article v-for="question in module.quiz" :key="question.id">
        <p class="text-sm">{{ question.prompt }}</p>
        <div v-for="(choice, index) in question.choices" :key="index">
          <p class="text-sm" :class="index === question.correctIndex ? 'font-semibold text-emerald-700' : 'text-ink-600'">
            {{ choice }}<span v-if="index === question.correctIndex"> — correct, lecturer only</span>
          </p>
          <p v-if="choiceFeedbackOf(question, index)" class="text-xs text-ink-600">Feedback: {{ choiceFeedbackOf(question, index) }}</p>
        </div>
      </article>
    </div>
    <div v-if="module.hintLadder">
      <h2 class="text-sm font-semibold">Hint ladder <span class="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">Given one at a time</span></h2>
      <p class="mt-1 text-xs text-ink-600">The Teacher agent puts each hint in its own words. If it cannot, students see the hint as written here.</p>
      <ol class="mt-2 list-decimal pl-5 text-sm">
        <li v-for="(rung, index) in module.hintLadder.rungs" :key="index">{{ rung }}</li>
      </ol>
    </div>
    <PracticePanel
      v-if="exercise"
      :key="module.id"
      :module-id="module.id"
      :exercise="exercise"
      :exercises="module.exercises.map(item => ({ id: item.id, title: item.title }))"
      student-id="preview"
      :active="true"
      :selecting="false"
      select-error=""
      :submitting="false"
      :editor-observation="false"
      @select-exercise="exerciseId = $event"
      @submit="() => {}"
    />
    <div v-if="exercisesWithTestFeedback.length">
      <h2 class="text-sm font-semibold">Exercise test feedback <span class="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">Lecturer only</span></h2>
      <div v-for="item in exercisesWithTestFeedback" :key="item.id" class="mt-2 flex flex-col gap-1">
        <p class="text-sm font-medium">{{ item.title }}</p>
        <template v-for="(test, index) in item.tests" :key="index">
          <p v-if="test.feedback" class="text-sm text-ink-600">Test {{ index + 1 }} ({{ test.name }}): {{ test.feedback }}</p>
        </template>
      </div>
    </div>
  </section>
</template>
