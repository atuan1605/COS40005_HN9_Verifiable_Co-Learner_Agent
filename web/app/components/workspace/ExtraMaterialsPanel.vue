<script setup lang="ts">
import type { ExtraMaterial } from '#shared/turn'
import PdfViewer from './PdfViewer.vue'

// Extra reading beside the course, shown as files in a viewer rather than as a module's
// Learn page. The lecturer chooses the files in the Course editor.
// It only reads, so it sends no turn.
const props = defineProps<{
  files: readonly ExtraMaterial[]
  // The file and page a reading suggestion card asked to open.
  target?: { url: string, page: number | null } | null
}>()

const emit = defineEmits<{
  close: []
}>()

const openUrl = ref(props.files[0]?.url ?? '')
const openFile = computed(() => props.files.find(file => file.url === openUrl.value) ?? props.files[0])
const downloadName = computed(() => `${openFile.value?.title ?? 'material'}.pdf`)

const desk = ref<HTMLElement | null>(null)
watch(openUrl, () => {
  if (desk.value) desk.value.scrollTop = 0
})

const openAt = ref<{ page: number } | null>(null)
watch(() => props.target, (target) => {
  if (!target) return
  openUrl.value = target.url
  openAt.value = { page: target.page ?? 1 }
}, { immediate: true })

// A file the student picks starts at its top, not at an earlier card's page.
function chooseFile(url: string) {
  openAt.value = null
  openUrl.value = url
}

function showPage(sheet: HTMLElement) {
  const box = desk.value
  if (box) box.scrollTop += sheet.getBoundingClientRect().top - box.getBoundingClientRect().top - 8
}
</script>

<template>
  <section
    class="flex h-full min-h-0 min-w-0 flex-col border-r border-ink-200 bg-paper"
    aria-label="Extra Materials"
  >
    <header class="flex shrink-0 items-center justify-between gap-4 border-b border-ink-200 bg-paper px-4 max-md:sr-only md:h-14 md:px-6">
      <h1 class="text-lg font-semibold tracking-tight text-ink-900">
        Extra Materials
      </h1>
      <button
        type="button"
        class="-mr-2 inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-ink-600 hover:bg-ink-100 hover:text-ink-900"
        @click="emit('close')"
      >
        <UIcon name="i-lucide-chevron-left" class="size-4" aria-hidden="true" />
        Back to module
      </button>
    </header>

    <p v-if="!openFile" class="px-4 py-10 text-center text-sm text-ink-500">
      This course has no extra materials yet.
    </p>
    <template v-else>
      <div class="grid shrink-0 grid-cols-2 gap-2 border-b border-ink-200 bg-ink-50 p-2" role="group" aria-label="Files">
        <button
          v-for="file in files"
          :key="file.url"
          type="button"
          class="flex min-h-11 min-w-0 items-center gap-2 rounded-md border px-3 text-left"
          :class="file.url === openFile.url ? 'border-brand-300 bg-paper text-ink-900' : 'border-transparent text-ink-600 hover:bg-ink-100 hover:text-ink-900'"
          :aria-pressed="file.url === openFile.url"
          :title="file.title"
          @click="chooseFile(file.url)"
        >
          <UIcon name="i-lucide-file-text" class="size-4 shrink-0" aria-hidden="true" />
          <span class="min-w-0 truncate text-sm font-medium">{{ file.title }}</span>
        </button>
      </div>

      <!-- The viewer: the file's name over its pages on a grey desk. -->
      <div class="flex shrink-0 items-center justify-between gap-3 border-b border-ink-200 bg-paper px-4">
        <p class="min-w-0 truncate font-mono text-xs text-ink-500">
          {{ downloadName }}
        </p>
        <a
          :href="openFile.url"
          :download="downloadName"
          class="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-medium text-brand-700 hover:text-brand-900"
        >
          <UIcon name="i-lucide-download" class="size-4" aria-hidden="true" />
          Download
        </a>
      </div>
      <div ref="desk" class="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto bg-ink-100 p-3 [scrollbar-gutter:stable] md:p-6">
        <PdfViewer :key="openFile.url" :src="openFile.url" :open-at="openAt" @show-page="showPage" />
      </div>
    </template>
  </section>
</template>
