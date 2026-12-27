<script setup lang="ts">
// The letters beside a module in the Course editor's outline and on the phone's module picker:
// A added, M modified since publishing, E a verified issue. A module with suggestions and no
// verified issue shows a blue dot.
import { rowMarks, type ChangeMark } from '~/lecturer/change-marks'

defineProps<{ change: ChangeMark | null, issue?: boolean, suggestion?: boolean }>()
</script>

<template>
  <span v-if="change || issue || suggestion" class="flex shrink-0 items-center gap-1">
    <span v-for="mark in rowMarks(change, Boolean(issue))" :key="mark.letter" class="w-3 text-center text-xs font-semibold" :class="mark.class" :title="mark.label">
      <span aria-hidden="true">{{ mark.letter }}</span>
      <span class="sr-only">{{ mark.label }}</span>
    </span>
    <span v-if="suggestion && !issue" class="flex w-3 justify-center" title="Has suggestions">
      <span class="size-2 rounded-full bg-brand-500" aria-hidden="true" />
      <span class="sr-only">Has suggestions</span>
    </span>
  </span>
</template>
