<script setup lang="ts">
import type { MaterialBlock } from '#shared/turn'
import ChatMarkdown from './ChatMarkdown.vue'
import MaterialVideo from './MaterialVideo.vue'
import PythonExample from './PythonExample.vue'

const props = defineProps<{
  blocks: readonly MaterialBlock[]
  // The student can tap an image to ask about it, as with selected text.
  askable?: boolean
}>()

// A line all in italics right under an image is its caption or credit, such as "*Diagram adapted from …*".
function isImageCaption(index: number): boolean {
  const block = props.blocks[index]
  return block?.type === 'text'
    && props.blocks[index - 1]?.type === 'image'
    && /^\*[^*\n]+\*$/.test(block.markdown.trim())
}
</script>

<template>
  <div class="flex min-w-0 max-w-full flex-col gap-6">
    <template v-for="(block, index) in blocks" :key="index">
      <div v-if="block.type === 'text'" class="material-text min-w-0 max-w-full text-sm leading-6 text-ink-700" :class="isImageCaption(index) ? '-mt-3 text-center' : ''" data-quote-source="materials">
        <ChatMarkdown :text="block.markdown" headings />
      </div>
      <div
        v-else-if="block.type === 'code'"
        class="min-w-0 max-w-full overflow-hidden rounded-[8px] border border-ink-200 bg-ink-50/90 shadow-[0px_1px_2px_0px_rgba(0,0,0,0.05)]"
      >
        <div class="flex h-9 items-center justify-between border-b border-ink-200 bg-ink-100/60 px-4">
          <p class="font-mono text-[11px] leading-[16.5px] text-ink-500">Example</p>
          <p class="font-mono text-[10px] leading-[15px] text-ink-400">Python</p>
        </div>
        <PythonExample :code="block.code" data-quote-source="materials" />
      </div>
      <!-- A white card in both themes, so a diagram drawn for paper stays readable on ink. -->
      <div v-else-if="block.type === 'image'" class="min-w-0 max-w-full overflow-hidden rounded-[8px] border border-ink-200 bg-white p-3" data-material-image>
        <component
          :is="askable ? 'button' : 'div'"
          :type="askable ? 'button' : undefined"
          :data-quote-image="askable ? block.alt : undefined"
          :title="askable ? 'Ask about this image' : undefined"
          class="block w-full"
          :class="askable ? 'cursor-pointer rounded-[6px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600' : ''"
        >
          <img :src="block.url" :alt="block.alt" class="mx-auto block h-auto max-w-full">
        </component>
      </div>
      <MaterialVideo v-else :url="block.url" :title="block.title" />
    </template>
  </div>
</template>
