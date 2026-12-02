<script setup lang="ts">
import type { EditorCounts } from '~/workspace/editor-observation'

const code = defineModel<string>({ required: true })

const props = defineProps<{
  active: boolean
}>()

const emit = defineEmits<{
  pasted: [characters: number]
  edited: [counts: EditorCounts]
}>()

const host = ref<HTMLElement | null>(null)
let editor: { destroy: () => void, requestMeasure: () => void } | null = null
let measureObserver: ResizeObserver | null = null
let alive = true

onMounted(async () => {
  const [{ EditorView, basicSetup }, { python }, { EditorState, Prec, Transaction }, { indentUnit }, { keymap }, { acceptCompletion }, { pythonHighlighting, pythonHighlightColours }] = await Promise.all([
    import('codemirror'),
    import('@codemirror/lang-python'),
    import('@codemirror/state'),
    import('@codemirror/language'),
    import('@codemirror/view'),
    import('@codemirror/autocomplete'),
    import('~/python/highlight'),
  ])
  const parent = host.value
  if (!alive || !parent) return

  editor = new EditorView({
    parent,
    state: EditorState.create({
      doc: code.value,
      extensions: [
        // Tab takes the highlighted suggestion. With no suggestion open it does
        // nothing here, so Tab still moves focus on and keyboard users are not trapped.
        Prec.highest(keymap.of([{ key: 'Tab', run: acceptCompletion }])),
        basicSetup,
        python(),
        pythonHighlighting,
        indentUnit.of('    '),
        EditorState.tabSize.of(4),
        EditorView.contentAttributes.of({
          'aria-label': 'Python editor',
          spellcheck: 'false',
          autocapitalize: 'none',
          autocorrect: 'off',
        }),
        EditorView.updateListener.of((update) => {
          if (!alive || !update.docChanged) return
          code.value = update.state.doc.toString()
          if (!props.active) return
          for (const transaction of update.transactions) {
            if (!transaction.docChanged) continue
            const event = transaction.annotation(Transaction.userEvent)?.split('.')[0]
            if (transaction.isUserEvent('input.paste')) {
              emit('edited', { edits: 0, corrections: 0, pastes: 1 })
              continue
            }
            if (event !== 'input' && event !== 'delete' && event !== 'undo' && event !== 'redo') continue
            let removed = false
            let inserted = false
            transaction.changes.iterChangedRanges((fromBefore, toBefore, fromAfter, toAfter) => {
              removed ||= fromBefore < toBefore
              inserted ||= fromAfter < toAfter
            })
            emit('edited', { edits: Number(removed) + Number(inserted), corrections: Number(removed), pastes: 0 })
          }
        }),
        EditorView.domEventHandlers({
          paste(event) {
            const text = event.clipboardData?.getData('text/plain') ?? ''
            if (text.length > 0) emit('pasted', text.length)
            return false
          },
        }),
        EditorView.theme({
          '&': { height: '100%', fontSize: 'var(--python-editor-font-size)', color: pythonHighlightColours.text },
          '.cm-scroller': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 'var(--python-editor-font-size)' },
          '.cm-content, .cm-line': { fontSize: 'var(--python-editor-font-size)' },
        }),
      ],
    }),
  })
  measureObserver = new ResizeObserver(() => {
    editor?.requestMeasure()
  })
  measureObserver.observe(parent)
})

watch(() => props.active, (active) => {
  if (active) editor?.requestMeasure()
})

onBeforeUnmount(() => {
  alive = false
  measureObserver?.disconnect()
  measureObserver = null
  editor?.destroy()
  editor = null
})
</script>

<template>
  <div
    ref="host"
    class="h-full"
  />
</template>

<style scoped>
:deep(.cm-editor) {
  height: 100%;
  background-color: transparent;
}

:deep(.cm-scroller) {
  overflow: auto;
}
</style>
