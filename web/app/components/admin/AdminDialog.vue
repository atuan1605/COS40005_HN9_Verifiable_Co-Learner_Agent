<script setup lang="ts">
// The modal every administrator page asks through: a confirmation or a short form. It opens
// with open(), closes with close() or Escape or a click on the backdrop, and animates both
// ways. While busy it will not close, so an action in flight is never hidden.
const props = defineProps<{ title: string, busy?: boolean }>()
const emit = defineEmits<{ closed: [] }>()

const dialog = ref<HTMLDialogElement | null>(null)
const titleId = useId()

function open() {
  if (dialog.value && !dialog.value.open) dialog.value.showModal()
}

// Plays the closing animation, then closes. With reduced motion there is no
// animation to wait for, so it closes at once.
async function close() {
  const element = dialog.value
  if (!element?.open || element.classList.contains('is-closing')) return
  element.classList.add('is-closing')
  await Promise.allSettled(element.getAnimations().map(animation => animation.finished))
  element.classList.remove('is-closing')
  element.close()
}

function dismiss() {
  if (!props.busy) void close()
}

function onClick(event: MouseEvent) {
  if (event.target === dialog.value) dismiss()
}

defineExpose({ open, close })
</script>

<template>
  <dialog
    ref="dialog"
    :aria-labelledby="titleId"
    class="admin-dialog m-auto w-[min(28rem,calc(100%-2rem))] rounded-xl border border-default bg-default p-0 text-default shadow-xl"
    @close="emit('closed')"
    @cancel.prevent="dismiss"
    @click="onClick"
  >
    <div class="flex flex-col gap-4 p-4 md:p-6">
      <h2
        :id="titleId"
        class="text-lg font-semibold tracking-tight text-highlighted [overflow-wrap:anywhere]"
      >
        {{ title }}
      </h2>
      <slot />
      <div class="flex flex-wrap justify-end gap-2">
        <slot name="actions" />
      </div>
    </div>
  </dialog>
</template>
