<script setup lang="ts">
// The Assistant panel's Chat tab, laid out as the student's conversation with the Teacher: what was
// said, with the Suggested edits of each answer, and the box to ask in along the bottom. The chat
// itself is held by the editor, so folding or closing the panel loses nothing.
import { assistantMessageLimit } from '#shared/assistant'
import type { CourseChat } from '~/lecturer/course-chat'
import { bubbleClass, nameClass, portraitClass, portraitSrc } from '~/workspace/message-style'
import { messageBoxEnterKeyHint, messageBoxHeight, messageBoxKeyAction, type Pointer } from '~/workspace/message-box'
import BusySpinner from '../BusySpinner.vue'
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

// The lecturer's own picture, once their profile has been opened this visit.
const pictureUrl = useState<string | null>('student-picture-url', () => null)

// The newest message is in view on opening the tab, on asking and on an answer.
const scroller = useTemplateRef<HTMLElement>('scroller')
const toNewest = () => nextTick(() => {
  if (scroller.value) scroller.value.scrollTop = scroller.value.scrollHeight
})
watch([() => entries.value.length, asking, failure], toNewest)

const box = useTemplateRef<HTMLTextAreaElement>('box')
const pointer = ref<Pointer>('fine')

function fitBox() {
  const element = box.value
  if (!element || element.getClientRects().length === 0) return
  const style = getComputedStyle(element)
  element.style.height = 'auto'
  const { height, scrolls } = messageBoxHeight({
    scrollHeight: element.scrollHeight,
    lineHeight: Number.parseFloat(style.lineHeight) || 24,
    paddingY: (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0),
  })
  element.style.height = `${height}px`
  element.style.overflowY = scrolls ? 'auto' : 'hidden'
}
watch(input, () => nextTick(fitBox))
onMounted(() => {
  pointer.value = window.matchMedia('(pointer: coarse)').matches ? 'coarse' : 'fine'
  fitBox()
  toNewest()
})

function submit() {
  props.chat.send()
}

function onKeydown(event: KeyboardEvent) {
  if (messageBoxKeyAction(event, pointer.value) !== 'send') return
  event.preventDefault()
  submit()
}

const portrait = 'mt-0.5 grid size-9 shrink-0 place-items-center overflow-hidden rounded border'
</script>

<template>
  <div class="flex h-full min-h-0 min-w-0 flex-col">
    <div ref="scroller" class="min-h-0 flex-1 overflow-y-auto px-4 py-6">
      <p v-if="!entries.length && !asking" class="text-sm text-ink-500">
        Ask about the course, or for a change to the open module. The Assistant reads the draft on screen, and nothing changes until you apply it.
      </p>
      <ol v-else class="flex min-w-0 flex-col gap-5" aria-label="Chat with the Assistant" aria-live="polite">
        <template v-for="(entry, index) in [...entries, ...(asking ? [{ role: 'lecturer' as const, text: asking }] : [])]" :key="index">
          <li v-if="entry.role === 'lecturer'" class="flex w-full min-w-0 justify-end">
            <div class="flex max-w-[96%] min-w-0 flex-row-reverse items-start gap-2">
              <span :class="[portrait, portraitClass.student]" aria-hidden="true">
                <img v-if="pictureUrl" :src="pictureUrl" alt="" class="size-full object-cover">
                <UIcon v-else name="i-lucide-user-round" class="size-5 text-ink-600" />
              </span>
              <article class="w-fit max-w-full min-w-0 text-sm/6" :class="bubbleClass.student">
                <p class="mb-1 text-xs font-semibold" :class="nameClass.student">You</p>
                <p class="whitespace-pre-wrap [overflow-wrap:anywhere]">{{ entry.text }}</p>
              </article>
            </div>
          </li>
          <li v-else class="flex w-full min-w-0 items-start gap-2">
            <span :class="[portrait, portraitClass.teacher]" aria-hidden="true">
              <img :src="portraitSrc.assistant" alt="" class="size-full object-cover [image-rendering:pixelated]">
            </span>
            <div class="flex min-w-0 flex-1 flex-col gap-2">
              <article v-if="entry.text" class="w-fit max-w-full min-w-0 text-sm/6 [overflow-wrap:anywhere]" :class="bubbleClass.teacher">
                <p class="mb-1 text-xs font-semibold" :class="nameClass.teacher">Assistant agent</p>
                <ChatMarkdown :text="entry.text" />
              </article>
              <SuggestedEditCard
                v-for="card in entry.cards"
                :key="card.key"
                class="bg-paper"
                :card="card"
                :state="chat.state(card)"
                :module-name="nameOf(card.moduleId)"
                @apply="chat.apply(card)"
                @undo="chat.undo(card)"
                @dismiss="chat.dismiss(card)"
                @again="emit('again', card.moduleId, entry.question)"
              />
              <p v-if="entry.leftOut" class="text-xs text-ink-500">{{ entry.leftOut }} proposed {{ entry.leftOut === 1 ? 'change was' : 'changes were' }} left out: not something the Assistant may change that way.</p>
            </div>
          </li>
        </template>
        <li v-if="asking" class="flex w-full min-w-0 items-start gap-2" role="status" aria-label="The Assistant agent is writing">
          <span :class="[portrait, portraitClass.teacher]" aria-hidden="true">
            <img :src="portraitSrc.assistant" alt="" class="size-full object-cover [image-rendering:pixelated]">
          </span>
          <article class="w-fit text-sm/6" :class="bubbleClass.teacher">
            <p class="mb-1 text-xs font-semibold" :class="nameClass.teacher">Assistant agent</p>
            <p class="flex items-center gap-1 py-1" aria-hidden="true">
              <span class="size-1.5 animate-pulse rounded-full bg-current opacity-70" />
              <span class="size-1.5 animate-pulse rounded-full bg-current opacity-70 [animation-delay:150ms]" />
              <span class="size-1.5 animate-pulse rounded-full bg-current opacity-70 [animation-delay:300ms]" />
            </p>
          </article>
        </li>
      </ol>
      <div v-if="failure" role="alert" class="mt-5 flex flex-col items-start gap-2 text-sm text-rose-700">
        <p class="min-w-0 [overflow-wrap:anywhere]">{{ failure.message }}</p>
        <button type="button" class="inline-flex min-h-11 items-center rounded-md border border-rose-200 bg-paper px-3 font-medium hover:bg-rose-50 md:min-h-8" :disabled="asking !== null" @click="chat.retry">Try again</button>
      </div>
    </div>
    <form class="shrink-0 border-t border-ink-200 bg-paper p-3 md:px-4" @submit.prevent="submit">
      <p class="mb-2 truncate text-xs text-ink-500">{{ openName === null ? 'No module is open, so no changes will be proposed.' : `About: ${openName || 'Untitled module'}` }}</p>
      <div class="flex items-end gap-2">
        <textarea
          ref="box"
          v-model="input"
          rows="1"
          :maxlength="assistantMessageLimit"
          :enterkeyhint="messageBoxEnterKeyHint(pointer)"
          aria-label="Message to the Assistant agent"
          placeholder="Message the Assistant"
          autocomplete="off"
          class="block min-w-0 flex-1 resize-none overflow-y-hidden rounded-md border border-ink-200 bg-paper px-3 py-2.5 text-base leading-6 text-ink-800 outline-none placeholder:text-ink-500 focus:border-brand-500 focus:ring-1 focus:ring-brand-500 md:py-1.5 md:text-sm md:leading-6"
          @keydown="onKeydown"
        />
        <button
          type="submit"
          class="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-md bg-accent px-4 text-sm font-medium text-on-accent shadow-xs hover:bg-accent-hover md:h-9 md:min-h-0"
          :disabled="asking !== null || !input.trim()"
          :aria-busy="asking !== null"
        >
          <BusySpinner v-if="asking !== null" />Send
        </button>
      </div>
    </form>
  </div>
</template>
