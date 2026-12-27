<script setup lang="ts">
// The letters beside a module in the Course editor's outline and on the phone's module picker:
// A added, M modified since publishing, E a verified issue.
import { rowMarks, type ChangeMark } from '~/lecturer/change-marks'

defineProps<{ change: ChangeMark | null, issue?: boolean }>()
</script>

<template>
  <span v-if="change || issue" class="flex shrink-0 gap-1">
    <span v-for="mark in rowMarks(change, Boolean(issue))" :key="mark.letter" class="w-3 text-center text-xs font-semibold" :class="mark.class" :title="mark.label">
      <span aria-hidden="true">{{ mark.letter }}</span>
      <span class="sr-only">{{ mark.label }}</span>
    </span>
  </span>
</template>
