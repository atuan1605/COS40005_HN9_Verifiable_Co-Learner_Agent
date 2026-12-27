<script setup lang="ts">
// One Suggested edit in the Assistant chat: what it changes, before and after, and Apply,
// Dismiss or Undo. An edit whose item no longer reads as the Assistant read it cannot be applied,
// and offers to ask again. A failing exercise can still be applied, with a warning.
import type { CardState, ChatCard } from '~/lecturer/course-chat'
import { editFields, editTitle } from '~/lecturer/suggested-edits'

const props = defineProps<{ card: ChatCard, state: CardState, moduleName: string }>()
const emit = defineEmits<{ apply: [], undo: [], dismiss: [], again: [] }>()

const fields = computed(() => editFields(props.card.edit))

const said = {
  ready: null,
  applied: 'Applied to the draft on screen. It is not saved yet.',
  done: 'Applied. The item has changed since, so this can no longer be undone.',
  stale: 'This has changed since.',
  gone: 'What this would change is no longer in the draft.',
  too_few: 'The module has too few left to remove this one.',
  dismissed: 'Dismissed.',
} as const

const solution = {
  checking: { text: 'Testing the reference solution…', class: 'text-muted' },
  passed: { text: 'The reference solution passes its three tests.', class: 'text-emerald-800' },
  failed: { text: 'Warning: the reference solution fails its tests.', class: 'text-rose-700' },
  timed_out: { text: 'Warning: the reference solution runs for more than ten seconds.', class: 'text-rose-700' },
  unchecked: { text: 'The reference solution could not be tested.', class: 'text-amber-800' },
} as const

const button = 'inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-md border px-2 text-sm font-medium md:min-h-8'
const plain = `${button} border-default bg-default text-highlighted hover:bg-ink-50`
const value = 'max-h-48 min-w-0 overflow-y-auto rounded-md border px-2 py-1.5 whitespace-pre-wrap text-ink-800 [overflow-wrap:anywhere]'
</script>

<template>
  <article class="flex min-w-0 flex-col gap-2 rounded-lg border border-default p-3" :aria-label="editTitle(card.edit)">
    <div class="min-w-0">
      <h4 class="text-sm font-semibold text-highlighted [overflow-wrap:anywhere]">{{ editTitle(card.edit) }}</h4>
      <p class="text-xs text-muted [overflow-wrap:anywhere]">{{ moduleName }}</p>
    </div>
    <template v-if="state !== 'dismissed'">
      <dl class="flex min-w-0 flex-col gap-2 text-sm">
        <div v-for="field in fields" :key="field.label" class="flex min-w-0 flex-col gap-1">
          <dt class="text-xs font-medium text-muted">{{ field.label }}</dt>
          <dd v-if="field.before !== null" :class="[value, 'border-rose-200 bg-rose-50', field.code ? 'font-mono text-xs' : '']">
            <span class="sr-only">Before: </span>{{ field.before }}
          </dd>
          <dd v-if="field.after !== null" :class="[value, 'border-emerald-200 bg-emerald-50', field.code ? 'font-mono text-xs' : '']">
            <span class="sr-only">After: </span>{{ field.after }}
          </dd>
        </div>
      </dl>
      <p v-if="card.solution" role="status" class="text-xs font-medium" :class="solution[card.solution].class">{{ solution[card.solution].text }}</p>
    </template>
    <p v-if="said[state]" role="status" class="text-xs text-muted">{{ said[state] }}</p>
    <div v-if="state === 'ready' || state === 'too_few'" class="grid grid-cols-2 gap-2">
      <button type="button" :class="[button, 'border-transparent bg-accent text-on-accent hover:bg-accent-hover disabled:pointer-events-none disabled:bg-ink-200 disabled:text-ink-500']" :disabled="state !== 'ready'" @click="emit('apply')">Apply</button>
      <button type="button" :class="plain" @click="emit('dismiss')">Dismiss</button>
    </div>
    <div v-else-if="state === 'stale'" class="grid grid-cols-2 gap-2">
      <button type="button" :class="plain" @click="emit('again')">Ask again</button>
      <button type="button" :class="plain" @click="emit('dismiss')">Dismiss</button>
    </div>
    <button v-else-if="state === 'applied'" type="button" :class="plain" @click="emit('undo')">
      <UIcon name="i-lucide-undo-2" class="size-4" aria-hidden="true" />Undo
    </button>
  </article>
</template>
