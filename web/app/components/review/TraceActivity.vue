<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import type { KnowledgeTraceActivity } from '#shared/staff-review'

// The student's activity between two Knowledge Tracing steps. It is drawn as a dashed well, not a
// row, so it is never read as evidence that moved mastery. Messages are only counted and linked.
const props = defineProps<{ activity: KnowledgeTraceActivity, label: string, conversationLink: RouteLocationRaw }>()

const lines = computed(() => {
  const { runs, hintRungs, materialsSeconds, largePastes, mistakes } = props.activity
  const out: string[] = []
  if (runs.length) out.push(`${runs.length} ${runs.length === 1 ? 'Run' : 'Runs'}: ${runs.map(run => `${run.exerciseId ?? '?'} ${run.outcome ?? ''}`.trim()).join(', ')}`)
  if (hintRungs.length) out.push(`Hint ${hintRungs.length === 1 ? 'rung' : 'rungs'} reached: ${hintRungs.join(', ')}`)
  if (materialsSeconds > 0) out.push(`On the materials for ${minutes(materialsSeconds)}`)
  if (largePastes.length) out.push(`Large ${largePastes.length === 1 ? 'paste' : 'pastes'}: ${largePastes.map(paste => `${paste.characters} characters${paste.exerciseId ? ` in ${paste.exerciseId}` : ''}`).join(', ')}`)
  if (mistakes.length) out.push(`Checked Mistake ${mistakes.length === 1 ? 'analysis' : 'analyses'}: ${mistakes.map(mistake => `${mistake.errorKind} on ${mistake.exerciseId ?? mistake.questionId ?? '?'}`).join(', ')}`)
  return out
})

const empty = computed(() => lines.value.length === 0 && props.activity.messageCount === 0)

function minutes(seconds: number): string {
  return seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`
}
</script>

<template>
  <div v-if="!empty" class="ml-6 rounded-md border border-dashed border-ink-300 bg-ink-50 px-3 py-2 text-xs text-ink-700" data-testid="trace-activity">
    <p class="font-medium text-ink-500">
      {{ label }} · not evidence
    </p>
    <ul class="mt-1 flex flex-col gap-0.5">
      <li v-for="line in lines" :key="line" class="[overflow-wrap:anywhere]">
        {{ line }}
      </li>
      <li v-if="activity.messageCount">
        <NuxtLink :to="conversationLink" class="text-brand-700 underline underline-offset-2">
          {{ activity.messageCount }} {{ activity.messageCount === 1 ? 'message' : 'messages' }} in the conversation
        </NuxtLink>
      </li>
    </ul>
  </div>
</template>
