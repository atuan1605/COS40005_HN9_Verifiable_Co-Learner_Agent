<script setup lang="ts">
import { descriptionFrom, descriptionText, type DescriptionText, type EditableDescription } from '~/lecturer/syllabus'

// The Course editor's Syllabus card: what the course teaches, who it is for, its languages and its
// hours. The lists are typed one item a line. With every field empty the course has no description.
const description = defineModel<EditableDescription>()

const typed = ref<DescriptionText>(descriptionText(description.value))
// The draft was replaced (loaded, imported or discarded), not typed here.
watch(description, (value) => {
  if (JSON.stringify(value) !== JSON.stringify(descriptionFrom(typed.value))) typed.value = descriptionText(value)
})

const lists = [
  { key: 'learn', label: 'What you will learn', rows: 6 },
  { key: 'audience', label: 'Who it is for', rows: 3 },
  { key: 'languages', label: 'Languages', rows: 2 },
] as const

function write(key: keyof DescriptionText, event: Event) {
  typed.value = { ...typed.value, [key]: (event.target as HTMLInputElement | HTMLTextAreaElement).value }
  description.value = descriptionFrom(typed.value)
}

const incomplete = computed(() => {
  const value = description.value
  return value !== undefined && (!value.learn.length || !value.audience.length || !value.languages.length || !(value.expectedHours > 0 && value.expectedHours <= 1000))
})

const field = 'w-full min-w-0 rounded-md border border-default bg-default px-3 text-base/6 text-default focus:border-brand-500 md:text-sm/5'
</script>

<template>
  <section aria-labelledby="syllabus-editor-title">
    <div>
      <h3 id="syllabus-editor-title" class="text-base font-semibold text-highlighted">Syllabus</h3>
      <p class="text-xs text-muted">What students read on the Syllabus page. Write one item on each line. Its topics come from your parts, module names and summaries.</p>
    </div>
    <label v-for="list in lists" :key="list.key" class="flex flex-col gap-1.5">
      <span class="text-sm font-medium text-ink-800">{{ list.label }}</span>
      <textarea :value="typed[list.key]" :rows="list.rows" :class="field" class="py-2" @input="write(list.key, $event)" />
    </label>
    <label class="flex flex-col gap-1.5">
      <span class="text-sm font-medium text-ink-800">Expected hours</span>
      <input :value="typed.expectedHours" type="number" inputmode="decimal" min="1" max="1000" step="any" :class="field" class="min-h-11 max-w-32 md:min-h-9" @input="write('expectedHours', $event)">
    </label>
    <p v-if="incomplete" role="status" class="text-sm text-amber-800">
      Fill in every Syllabus field, with hours up to 1000, before you save. Or empty them all to leave this part out.
    </p>
  </section>
</template>
