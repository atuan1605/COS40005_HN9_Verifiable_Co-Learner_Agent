<script setup lang="ts">
// The Assistant panel's Chat tab: what was said, the Suggested edits of each answer, and the box
// to ask in. The chat itself is held by the editor, so closing the panel loses nothing.
import { assistantMessageLimit } from '#shared/assistant'
import type { CourseChat } from '~/lecturer/course-chat'
import ChatMarkdown from '../workspace/ChatMarkdown.vue'
import SuggestedEditCard from './SuggestedEditCard.vue'

const props = defineProps<{
  chat: CourseChat
  modules: readonly { id: string, name: string }[]
  // The open module's name, or null on the course details.
  openName: string | null
}>()
const emit = defineEmits<{ again: [moduleId: string, question: string] }>()

const { entries, input, asking, failure } = props.chat

const nameOf = (id: string) => {
  const module = props.modules.find(candidate => candidate.id === id)
  return module ? module.name || 'Untitled module' : 'A removed module'
}

// The newest message is in view, on opening the tab and as answers arrive.
const end = useTemplateRef<HTMLElement>('end')
const toEnd = () => nextTick(() => end.value?.scrollIntoView({ block: 'nearest' }))
onMounted(() => { if (entries.value.length) toEnd() })
watch([() => entries.value.length, asking, failure], toEnd)

function submit() {
  props.chat.send()
}
</script>

<template>
  <div class="flex min-w-0 flex-col gap-3">
    <p v-if="!entries.length && !asking" class="text-sm text-muted">
      Ask about the course, or for a change to the open module. The Assistant reads the draft on screen, and nothing changes until you apply it.
    </p>
    <ol v-if="entries.length || asking" class="flex min-w-0 flex-col gap-3" aria-label="Chat with the Assistant" aria-live="polite">
      <li v-for="(entry, index) in entries" :key="index" class="flex min-w-0 flex-col gap-2">
        <p v-if="entry.role === 'lecturer'" class="ml-6 rounded-lg bg-self px-3 py-2 text-sm whitespace-pre-wrap text-on-self [overflow-wrap:anywhere]">
          <span class="sr-only">You: </span>{{ entry.text }}
        </p>
        <template v-else>
          <div v-if="entry.text" class="min-w-0 text-sm text-ink-800 [overflow-wrap:anywhere]">
            <span class="sr-only">Assistant: </span>
            <ChatMarkdown :text="entry.text" />
          </div>
          <SuggestedEditCard
            v-for="card in entry.cards"
            :key="card.key"
            :card="card"
            :state="chat.state(card)"
            :module-name="nameOf(card.moduleId)"
            @apply="chat.apply(card)"
            @undo="chat.undo(card)"
            @dismiss="chat.dismiss(card)"
            @again="emit('again', card.moduleId, entry.question)"
          />
          <p v-if="entry.leftOut" class="text-xs text-muted">{{ entry.leftOut }} proposed {{ entry.leftOut === 1 ? 'change was' : 'changes were' }} left out: not something the Assistant may change that way.</p>
        </template>
      </li>
      <li v-if="asking" class="flex min-w-0 flex-col gap-2">
        <p class="ml-6 rounded-lg bg-self px-3 py-2 text-sm whitespace-pre-wrap text-on-self [overflow-wrap:anywhere]">{{ asking }}</p>
        <p class="text-sm text-muted">The Assistant is answering…</p>
      </li>
    </ol>
    <div v-if="failure" role="alert" class="flex flex-col items-start gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
      <p class="min-w-0 [overflow-wrap:anywhere]">{{ failure.message }}</p>
      <button type="button" class="inline-flex min-h-11 items-center rounded-md border border-rose-200 bg-default px-3 font-medium text-rose-700 md:min-h-8" :disabled="asking !== null" @click="chat.retry">Try again</button>
    </div>
    <form class="sticky -bottom-3 -mb-3 flex flex-col gap-2 bg-default pt-1 pb-3" @submit.prevent="submit">
      <label class="flex flex-col gap-1">
        <span class="text-xs text-muted [overflow-wrap:anywhere]">{{ openName === null ? 'No module is open, so no changes will be proposed.' : `About: ${openName || 'Untitled module'}` }}</span>
        <textarea
          v-model="input"
          rows="2"
          :maxlength="assistantMessageLimit"
          aria-label="Message to the Assistant"
          class="w-full min-w-0 rounded-md border border-default bg-default px-3 py-2 text-base/6 text-default placeholder:text-ink-400 focus:border-brand-500 md:text-sm/5"
          placeholder="Ask the Assistant…"
          @keydown.enter.exact="(event) => { if (!event.isComposing) { event.preventDefault(); submit() } }"
        />
      </label>
      <button type="submit" class="inline-flex min-h-11 items-center justify-center gap-2 self-stretch rounded-md bg-accent px-4 text-sm font-medium text-on-accent hover:bg-accent-hover disabled:pointer-events-none disabled:bg-ink-200 disabled:text-ink-500 md:min-h-9 md:self-end" :disabled="asking !== null || !input.trim()">
        <UIcon name="i-lucide-send" class="size-4" aria-hidden="true" />Send
      </button>
    </form>
    <!-- After the box, so bringing this into view leaves nothing under it. -->
    <div ref="end" />
  </div>
</template>
