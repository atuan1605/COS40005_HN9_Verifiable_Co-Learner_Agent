<script setup lang="ts" generic="T extends string">
// Underlined tabs for the views inside an administrator page, styled like the header's own
// tabs. They follow the ARIA tab pattern: arrows, Home and End move between tabs and focus the
// one that takes over. Each panel is `${id}-panel`, labelled by its tab `${id}-tab`.
const props = defineProps<{ tabs: readonly { id: T, label: string }[], label: string }>()
const current = defineModel<T>({ required: true })

const buttons = ref<HTMLButtonElement[]>([])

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
  current.value = props.tabs[next]!.id
  void nextTick(() => buttons.value[next]?.focus())
}
</script>

<template>
  <div
    role="tablist"
    :aria-label="label"
    class="flex gap-1 overflow-x-auto border-b border-default"
  >
    <button
      v-for="(item, index) in tabs"
      :id="`${item.id}-tab`"
      :key="item.id"
      ref="buttons"
      type="button"
      role="tab"
      :aria-selected="current === item.id"
      :aria-controls="`${item.id}-panel`"
      :tabindex="current === item.id ? 0 : -1"
      class="relative -mb-px inline-flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors md:min-h-10"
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
