<script setup lang="ts">
import type { LecturerStudent } from '#shared/lecturer'
import PieChart from '~/components/lecturer/PieChart.vue'
import { progressGroupColours, progressGroups, type ProgressGroupKey } from '~/lecturer/course-overview'

// The students given, as a pie of how far through the course they are.
const props = defineProps<{
  students: LecturerStudent[]
  // The Course progress group the tab is filtered to, or empty.
  highlight?: ProgressGroupKey | ''
}>()

const highlighted = computed(() => progressGroups(props.students).find(group => group.key === props.highlight)?.label)
const slices = computed(() => progressGroups(props.students).map(({ key, label, count }) => ({ label, count, ...progressGroupColours[key] })))
</script>

<template>
  <PieChart :slices="slices" :highlight="highlighted" label="Students by Course progress" unit="students" />
</template>
