<script setup lang="ts" generic="T extends string">
// Underlined tabs for the views inside an administrator page, styled like the header's own
// tabs. They follow the ARIA tab pattern: arrows, Home and End move between tabs and focus the
// one that takes over. On a phone the tabs share the width in equal cells. Each panel is `${id}-panel`, labelled by its tab `${id}-tab`.
const props = defineProps<{ tabs: readonly { id: T, label: string }[], label: string }>()
const current = defineModel<T>({ required: true })

function onKeydown(event: KeyboardEvent, index: number) {
  const count = props.tabs.length
  const next = {
    ArrowRight: (index + 1) % count,
    ArrowLeft: (index - 1 + count) % count,
    Home: 0,
    End: count - 1,
  }[event.key]
  if (next === undefined) return
  event.preventDefault()
  const id = props.tabs[next]!.id
  current.value = id
  void nextTick(() => document.getElementById(`${id}-tab`)?.focus())
}
</script>

<template>
  <div
    role="tablist"
    :aria-label="label"
    class="grid auto-cols-fr grid-flow-col border-b border-default md:flex md:gap-1 md:overflow-x-auto md:overflow-y-hidden"
  >
    <button
      v-for="(item, index) in tabs"
      :id="`${item.id}-tab`"
      :key="item.id"
      type="button"
      role="tab"
      :aria-selected="current === item.id"
      :aria-controls="`${item.id}-panel`"
      :tabindex="current === item.id ? 0 : -1"
      class="relative -mb-px inline-flex min-h-11 min-w-0 items-center justify-center border-b-2 px-1 text-center text-xs font-medium transition-colors md:min-h-10 md:shrink-0 md:px-3 md:text-sm md:whitespace-nowrap"
      :class="current === item.id
        ? 'border-brand-500 text-highlighted'
        : 'border-transparent text-muted hover:border-ink-300 hover:text-default'"
      @click="current = item.id"
      @keydown="onKeydown($event, index)"
    >
      {{ item.label }}
    </button>
  </div>
</template>
