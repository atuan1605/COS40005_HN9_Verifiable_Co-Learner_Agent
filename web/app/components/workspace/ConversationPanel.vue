<script setup lang="ts">
import { isTeacherFallback, type ConversationMessage, type ExtraMaterial, type Quote, type ReadingSuggestion, type TurnTrace } from '#shared/turn'
import { bubbleClass, eventClass, metaClass, nameClass, portraitClass, portraitSrc } from '~/workspace/message-style'
import { dateMessages } from '~/workspace/conversation-dates'
import { findCommand, findHintChosenBy, isEmptyFind, offersFindHint, splitFind, suggestedFile } from '~/workspace/find'
import { messageBoxEnterKeyHint, messageBoxHeight, messageBoxKeyAction, type Pointer } from '~/workspace/message-box'
import BusySpinner from '../BusySpinner.vue'
import ChatMarkdown from './ChatMarkdown.vue'
import StudentText from './StudentText.vue'

const props = defineProps<{
  messages: ConversationMessage[]
  displayName: string
  trace: TurnTrace | null
  sending: boolean
  sendError: string
  // Why the Teacher takes no messages just now; empty when it does.
  paused?: string
  streamingTeacher: string
  submissionProgress?: string
  loading?: boolean
  floating?: boolean
  notice?: string
  portraitUrl?: string | null
  incomingQuote?: Quote | null
  // The Extra Materials a reading suggestion card can open.
  files?: readonly ExtraMaterial[]
}>()

const emit = defineEmits<{
  send: [text: string, quote: Quote | null]
  openLearn: []
  openReading: [url: string, page: number | null]
  close: []
  openInterview: []
  active: []
}>()

interface BubbleRow {
  key: string
  kind: 'bubble'
  author: 'student' | 'teacher'
  name: string
  role: string
  text: string
  openInLearn: boolean
  writing: boolean
  day: string | null
  time: string | null
  quote: Quote | null
  // The passage the Teacher suggests reading, shown as a card under the reply.
  readingSuggestion: ReadingSuggestion | null
}

interface TypingRow {
  key: string
  kind: 'typing'
  author: 'teacher'
  name: string
  progress: string
}

interface EventRow {
  key: string
  kind: 'event'
  name: string
  text: string
  day: string | null
  time: string | null
}

const text = ref('')
const messageBox = ref<HTMLTextAreaElement | null>(null)
const pointer = ref<Pointer>('fine')
const enterKeyHint = computed(() => messageBoxEnterKeyHint(pointer.value))

function fitMessageBox() {
  const box = messageBox.value
  if (!box || box.getClientRects().length === 0) return
  const style = getComputedStyle(box)
  box.style.height = 'auto'
  // An empty box is sized to its placeholder, so the whole Approach prompt shows.
  const empty = box.value === ''
  if (empty) box.value = box.placeholder
  const scrollHeight = box.scrollHeight
  if (empty) box.value = ''
  const { height, scrolls } = messageBoxHeight({
    scrollHeight,
    lineHeight: Number.parseFloat(style.lineHeight) || 24,
    paddingY: (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0),
  })
  box.style.height = `${height}px`
  box.style.overflowY = scrolls ? 'auto' : 'hidden'
}

// A textarea cannot style part of its text, so a layer behind it tints the command.
const typedFind = computed(() => splitFind(text.value, { typing: true }))
// How far the box has scrolled, so the tint moves with the first line.
const boxScroll = ref(0)

const findHint = computed(() => !props.sending && offersFindHint(text.value))
// Raised when a `/find` with no question was to be sent; the message stays in the box.
const findReminder = ref(false)
watch(text, (value) => {
  if (!isEmptyFind(value)) findReminder.value = false
})

function chooseFindHint() {
  text.value = `${findCommand} `
  // Focused within the tap, so a phone keeps its keyboard open.
  messageBox.value?.focus()
  emit('active')
}

function openReading(suggestion: ReadingSuggestion) {
  const file = suggestedFile(suggestion, props.files ?? [])
  if (file) emit('openReading', file.url, suggestion.page)
}

function onMessageKeydown(event: KeyboardEvent) {
  if (findHint.value && findHintChosenBy(event, pointer.value)) {
    event.preventDefault()
    chooseFindHint()
    return
  }
  if (messageBoxKeyAction(event, pointer.value) !== 'send') return
  event.preventDefault()
  submit()
}

watch(text, () => nextTick(fitMessageBox))
const quote = ref<Quote | null>(null)
watch(() => props.incomingQuote, (value) => {
  quote.value = value ?? null
})
const pending = ref('')
const scroller = ref<HTMLElement | null>(null)
let revealObserver: IntersectionObserver | null = null
const mounted = ref(false)

function scrollToNewest() {
  const element = scroller.value
  if (!element || element.clientHeight === 0) return
  element.scrollTop = element.scrollHeight
}

// Set while the student reads earlier messages, so new text does not pull them down.
const awayFromNewest = ref(false)

function noteScroll() {
  const element = scroller.value
  if (!element || element.clientHeight === 0) return
  awayFromNewest.value = element.scrollHeight - element.scrollTop - element.clientHeight > 80
}

function returnToNewest() {
  const element = scroller.value
  if (!element) return
  // A reply still being written would outgrow a smooth scroll's target.
  const instant = props.sending || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  element.scrollTo({ top: element.scrollHeight, behavior: instant ? 'instant' : 'smooth' })
}

const rows = computed(() => {
  // Dated in the browser's time zone. On the server the times are hidden so
  // the first render cannot disagree with the student's clock.
  const dates = mounted.value
    ? dateMessages(props.messages)
    : props.messages.map(() => ({ day: null, time: null }))
  const shown: Array<BubbleRow | EventRow | TypingRow> = props.messages.map((message, index) => {
    const { day, time } = dates[index]!
    if (message.author === 'event') {
      return {
        key: message.id,
        kind: 'event' as const,
        name: message.name,
        text: message.text,
        day,
        time,
      }
    }
    return {
      key: message.id,
      kind: 'bubble' as const,
      author: message.author,
      name: message.name,
      role: message.role,
      text: message.text,
      openInLearn: message.openInLearn,
      writing: false,
      day,
      time,
      quote: message.quote ?? null,
      readingSuggestion: message.readingSuggestion ?? null,
    }
  })

  if (props.sending && pending.value) {
    shown.push({
      key: 'pending-student',
      kind: 'bubble',
      author: 'student',
      name: props.displayName,
      role: 'Student',
      text: pending.value,
      openInLearn: false,
      writing: false,
      day: null,
      time: null,
      quote: quote.value,
      readingSuggestion: null,
    })
  }
  if (props.streamingTeacher) {
    shown.push({
      key: 'streaming-teacher',
      kind: 'bubble',
      author: 'teacher',
      name: 'Teacher agent',
      role: '',
      text: props.streamingTeacher,
      openInLearn: false,
      writing: true,
      day: null,
      time: null,
      quote: null,
      readingSuggestion: null,
    })
  }
  else if (props.sending) {
    shown.push({
      key: 'typing-teacher',
      kind: 'typing',
      author: 'teacher',
      name: 'Teacher agent',
      progress: props.submissionProgress ?? '',
    })
  }
  return shown
})

// A message the Teacher answered with nothing at all would otherwise look ignored.
const unanswered = computed(() => {
  const last = props.messages.at(-1)
  return !props.sending && !props.sendError && !props.notice && last?.author === 'student'
})

watch(() => [rows.value.length, props.streamingTeacher, props.sending, props.messages[0]?.id] as const, ([, , sending, first], [, , wasSending, wasFirst]) => {
  // The student's own message, or another conversation, always opens at the newest.
  const opensAtNewest = (sending && !wasSending) || first !== wasFirst
  if (opensAtNewest || !awayFromNewest.value) nextTick(scrollToNewest)
})

onMounted(() => {
  pointer.value = window.matchMedia('(pointer: coarse)').matches ? 'coarse' : 'fine'
  fitMessageBox()
  window.addEventListener('resize', fitMessageBox)

  mounted.value = true
  const element = scroller.value
  if (!element) return
  let wasHidden = element.clientHeight === 0
  revealObserver = new IntersectionObserver((entries) => {
    const visible = entries.some(entry => entry.isIntersecting)
    if (visible && wasHidden) {
      fitMessageBox()
      scrollToNewest()
      nextTick(scrollToNewest)
    }
    wasHidden = !visible
  })
  revealObserver.observe(element)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', fitMessageBox)
  revealObserver?.disconnect()
  revealObserver = null
})

function submit() {
  const value = text.value.trim()
  if (!value || props.sending || props.paused) return
  if (isEmptyFind(value)) {
    findReminder.value = true
    messageBox.value?.focus()
    return
  }
  pending.value = value
  emit('send', value, quote.value)
}

watch(() => props.sending, (sending) => {
  if (sending) return
  if (!props.sendError && text.value.trim() === pending.value) {
    text.value = ''
    quote.value = null
  }
  pending.value = ''
})
</script>

<template>
  <section
    class="flex h-full min-h-0 min-w-0 flex-col bg-ink-50/40"
    aria-label="Conversation"
  >
    <header
      class="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-ink-200 bg-paper px-4 md:h-14 md:flex-nowrap lg:px-6"
      :class="floating ? '' : 'max-md:sr-only'"
    >
      <div class="flex min-w-0 flex-col gap-0.5">
        <div class="flex items-center gap-2">
          <h2 class="text-sm font-semibold text-ink-900">
            Teacher agent conversation
          </h2>
          <span
            v-if="floating"
            class="hidden size-1.5 shrink-0 rounded-full bg-emerald-500 lg:block"
            aria-hidden="true"
          />
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <button
          v-if="floating"
          type="button"
          class="ml-1 inline-flex size-11 items-center justify-center rounded-sm text-ink-500 hover:bg-ink-100 hover:text-ink-900 md:size-7"
          aria-label="Close conversation"
          @click="emit('close')"
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
    </header>

    <div class="relative flex min-h-0 flex-1 flex-col">
      <div
        ref="scroller"
        class="min-h-0 flex-1 overflow-y-auto px-4 py-6"
        @scroll.passive="noteScroll"
      >
        <p
          v-if="loading"
          role="status"
          class="text-sm text-ink-400"
        >
          Loading conversation
        </p>
        <p
          v-else-if="rows.length === 0"
          class="text-sm text-ink-400"
        >
          No messages yet.
        </p>
        <ol
          v-else
          class="flex flex-col gap-5"
        >
          <template
            v-for="row in rows"
            :key="row.key"
          >
          <li
            v-if="row.kind !== 'typing' && row.day"
            class="flex w-full items-center gap-3"
            data-day-separator
          >
            <span class="h-px flex-1 bg-ink-200" aria-hidden="true" />
            <span class="text-xs font-medium text-ink-500">{{ row.day }}</span>
            <span class="h-px flex-1 bg-ink-200" aria-hidden="true" />
          </li>
          <li
            class="flex w-full"
            :class="row.kind === 'event' ? 'justify-center' : row.author === 'student' ? 'justify-end' : 'justify-start'"
          >
            <p
              v-if="row.kind === 'bubble' && row.author === 'teacher' && isTeacherFallback(row.text)"
              class="text-sm text-rose-600"
              data-teacher-error
            >
              {{ row.text }}
            </p>
            <p
              v-else-if="row.kind === 'event'"
              :class="eventClass"
            >
              {{ row.name }} · {{ row.text }}<template v-if="row.time">
                · <time data-message-time>{{ row.time }}</time></template>
            </p>
            <div
              v-else-if="row.kind === 'typing'"
              class="flex max-w-[96%] items-start gap-2 md:gap-3"
              role="status"
              :aria-label="row.progress || `${row.name} is writing`"
            >
              <span
                v-if="!row.progress"
                class="mt-0.5 size-9 shrink-0 overflow-hidden rounded border md:size-10"
                :class="portraitClass[row.author]"
                aria-hidden="true"
              >
                <img
                  :src="portraitSrc[row.author]"
                  alt=""
                  class="size-full object-cover [image-rendering:pixelated]"
                >
              </span>
              <article
                class="w-fit max-w-full min-w-0 text-sm/6"
                :class="bubbleClass[row.author]"
              >
                <p class="mb-1 text-xs font-semibold" :class="nameClass[row.author]">
                  {{ row.progress || row.name }}
                </p>
                <p class="flex items-center gap-1 py-1" aria-hidden="true">
                  <span class="size-1.5 animate-pulse rounded-full bg-current opacity-70" />
                  <span class="size-1.5 animate-pulse rounded-full bg-current opacity-70 [animation-delay:150ms]" />
                  <span class="size-1.5 animate-pulse rounded-full bg-current opacity-70 [animation-delay:300ms]" />
                </p>
              </article>
            </div>
            <div
              v-else
              class="flex max-w-[96%] items-start gap-2 md:gap-3"
              :class="row.author === 'student' ? 'flex-row-reverse' : 'flex-row'"
            >
              <span
                class="mt-0.5 size-9 shrink-0 overflow-hidden rounded border md:size-10"
                :class="portraitClass[row.author]"
                :data-portrait="row.author"
                aria-hidden="true"
              >
                <img
                  :src="row.author === 'student' && portraitUrl ? portraitUrl : portraitSrc[row.author]"
                  alt=""
                  class="size-full object-cover"
                  :class="row.author === 'student' && portraitUrl ? '' : '[image-rendering:pixelated]'"
                >
              </span>
              <article
                class="w-fit max-w-full min-w-0 text-sm/6 break-words"
                :class="bubbleClass[row.author]"
                :data-quote-source="row.author === 'student' ? undefined : 'agent'"
              >
                <p class="mb-1 flex items-baseline gap-2 text-xs">
                  <span
                    class="font-semibold"
                    :class="nameClass[row.author]"
                  >{{ row.name }}</span>
                  <span
                    v-if="row.role"
                    :class="metaClass[row.author]"
                  >{{ row.role }}</span>
                  <time
                    v-if="row.time"
                    class="ml-auto pl-2 tabular-nums"
                    :class="metaClass[row.author]"
                    data-message-time
                  >{{ row.time }}</time>
                </p>
                <blockquote
                  v-if="row.kind === 'bubble' && row.quote"
                  class="mb-2 border-l-2 border-current/30 pl-2 text-xs/5 whitespace-pre-wrap opacity-80"
                >{{ row.quote.text }}</blockquote>
                <StudentText
                  v-if="row.author === 'student'"
                  :text="row.text"
                />
                <ChatMarkdown
                  v-else
                  :text="row.text"
                  :writing="row.writing"
                />
                <button
                  v-if="row.openInLearn"
                  type="button"
                  class="mt-2 text-xs font-medium text-brand-700 underline decoration-brand-300 underline-offset-2 hover:decoration-brand-700"
                  @click="emit('openLearn')"
                >
                  Open in Learn
                </button>
                <component
                  :is="suggestedFile(row.readingSuggestion, files ?? []) ? 'button' : 'aside'"
                  v-if="row.kind === 'bubble' && row.readingSuggestion"
                  :type="suggestedFile(row.readingSuggestion, files ?? []) ? 'button' : undefined"
                  class="mt-3 flex w-full min-w-0 flex-col gap-0.5 rounded-md border border-brand-200 bg-brand-50 px-3 py-2 text-left text-xs/5 text-ink-800"
                  :class="suggestedFile(row.readingSuggestion, files ?? []) ? 'min-h-11 cursor-pointer hover:border-brand-500 hover:bg-brand-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600' : ''"
                  data-reading-suggestion
                  @click="openReading(row.readingSuggestion)"
                >
                  <span class="font-semibold text-brand-700">Suggested reading</span>
                  <span class="font-medium">{{ row.readingSuggestion.documentTitle }}</span>
                  <span class="text-ink-500">
                    {{ row.readingSuggestion.section }}<template v-if="row.readingSuggestion.page !== null">, page {{ row.readingSuggestion.page }}</template>
                  </span>
                  <span
                    v-if="suggestedFile(row.readingSuggestion, files ?? [])"
                    class="font-medium text-brand-700 underline decoration-brand-300 underline-offset-2"
                  >Open the PDF</span>
                </component>
              </article>
            </div>
          </li>
          </template>
        </ol>
        <p
          v-if="unanswered"
          role="alert"
          class="mt-5 text-sm text-rose-600"
        >
          The Teacher agent is not responding. Please try again.
        </p>
        <p
          v-if="sendError"
          role="alert"
          class="mt-5 text-sm text-rose-600"
        >
          {{ sendError }}
        </p>
      </div>
      <button
        v-if="awayFromNewest"
        type="button"
        class="absolute inset-x-0 bottom-3 mx-auto grid size-11 place-items-center rounded-full border border-brand-300 bg-paper text-brand-700 shadow-md hover:border-brand-500 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 md:size-10"
        aria-label="Go to the newest message"
        title="Go to the newest message"
        data-return-to-newest
        @click="returnToNewest"
      >
        <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
      </button>
    </div>

    <form
      class="shrink-0 border-t border-ink-200 bg-paper p-3 md:px-4"
      @submit.prevent="submit"
    >
      <button
        v-if="findHint"
        type="button"
        class="mb-2 flex min-h-11 w-full min-w-0 items-center gap-2 rounded-md border border-brand-200 bg-brand-50 px-3 py-1.5 text-left text-sm text-ink-800 hover:border-brand-500 hover:bg-brand-100 md:min-h-9"
        data-find-hint
        @mousedown.prevent
        @click="chooseFindHint"
      >
        <span class="shrink-0 font-mono font-semibold text-brand-700">{{ findCommand }}</span>
        <span class="min-w-0">Search the Extra Materials</span>
      </button>
      <p
        v-if="findReminder"
        role="alert"
        class="mb-2 text-xs text-ink-700"
      >
        Type your question after {{ findCommand }}, for example “{{ findCommand }} how does a for loop work?”
      </p>
      <div
        v-if="paused"
        class="mb-2 flex min-w-0 items-center justify-between gap-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-1 text-sm text-ink-900"
      >
        <p id="teacher-paused" role="status" class="min-w-0">{{ paused }}</p>
        <button
          type="button"
          class="min-h-11 shrink-0 rounded-md px-2 font-medium text-brand-700 hover:bg-amber-100 md:min-h-9"
          @click="emit('openInterview')"
        >
          Interview
        </button>
      </div>
      <div class="flex items-end gap-2">
        <div class="flex min-w-0 flex-1 items-start gap-1.5 rounded-md border border-ink-200 bg-paper pl-2 focus-within:border-brand-500 focus-within:ring-1 focus-within:ring-brand-500">
          <span
            v-if="quote"
            class="mt-2 inline-flex max-w-[40%] shrink-0 items-center gap-0.5 rounded-full md:mt-1 bg-ink-200 py-0.5 pr-0.5 pl-2 text-xs leading-4 text-ink-800"
          >
            <span class="truncate">{{ quote.text }}</span>
            <button
              type="button"
              class="inline-flex size-6 items-center justify-center rounded-full hover:bg-ink-300"
              aria-label="Remove quote"
              :disabled="sending"
              @click.prevent="quote = null"
            >
              <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </span>
          <div class="relative min-w-0 flex-1">
            <!-- Same padding and type as the textarea, so the tint sits right behind /find.
                 The mark has no padding of its own: its shadow widens it without moving text. -->
            <div
              v-if="typedFind"
              class="pointer-events-none absolute inset-0 overflow-hidden"
              :class="sending ? 'opacity-60' : ''"
              aria-hidden="true"
              data-find-highlight
            >
              <p
                class="py-2.5 pr-3 pl-1 text-base leading-6 whitespace-pre text-transparent select-none md:py-1.5 md:text-sm md:leading-6"
                :style="{ transform: `translateY(-${boxScroll}px)` }"
              ><span class="rounded-xs bg-brand-100 shadow-[0_0_0_2px_var(--color-brand-100)]">{{ typedFind.command }}</span></p>
            </div>
            <label class="block">
              <span class="sr-only">Message</span>
              <textarea
                ref="messageBox"
                data-composer-input
                v-model="text"
                name="message"
                rows="1"
                :enterkeyhint="enterKeyHint"
                placeholder="Message the Teacher agent"
                autocomplete="off"
                :disabled="sending || !!paused"
                :aria-describedby="paused ? 'teacher-paused' : undefined"
                class="relative block w-full resize-none overflow-y-hidden bg-transparent py-2.5 pr-3 pl-1 text-base leading-6 text-ink-800 outline-none placeholder:text-ink-500 disabled:opacity-60 md:py-1.5 md:text-sm md:leading-6"
                @input="emit('active'); fitMessageBox()"
                @keydown="onMessageKeydown"
                @scroll="boxScroll = ($event.target as HTMLTextAreaElement).scrollTop"
              />
            </label>
          </div>
        </div>
        <button
          type="submit"
          class="min-h-11 min-w-11 shrink-0 rounded-md bg-accent px-4 text-sm font-medium text-on-accent shadow-xs hover:bg-accent-hover disabled:bg-accent disabled:text-on-accent disabled:opacity-100 md:h-9 md:min-h-0 md:min-w-0"
          :disabled="sending || !!paused || text.trim().length === 0"
          :aria-busy="sending"
        >
          <span class="inline-flex items-center gap-1.5">
            <BusySpinner v-if="sending" />
            Send
          </span>
        </button>
      </div>
      <p
        v-if="notice"
        role="status"
        class="mt-2 text-xs text-ink-500"
      >
        {{ notice }}
      </p>
    </form>
  </section>
</template>
