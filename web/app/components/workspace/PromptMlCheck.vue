<script setup lang="ts">
import { checkEnglishDraft, maxPromptCheckLength, type ModelResult } from '~/workspace/ml-models'

const props = defineProps<{ text: string, disabled: boolean }>()

const checking = ref(false)
const result = ref<ModelResult | null>(null)
const error = ref('')
const tooLong = computed(() => Array.from(props.text.trim()).length > maxPromptCheckLength)
let checkId = 0

watch(() => props.text, () => {
  checkId += 1
  checking.value = false
  result.value = null
  error.value = ''
}, { flush: 'sync' })

onBeforeUnmount(() => { checkId += 1 })

async function checkDraft() {
  if (props.disabled || checking.value || tooLong.value || !props.text.trim()) return
  const id = ++checkId
  checking.value = true
  result.value = null
  error.value = ''
  try {
    const scored = await checkEnglishDraft(props.text)
    if (id === checkId) result.value = scored
  }
  catch {
    if (id === checkId) error.value = 'The draft check is unavailable. Try again.'
  }
  finally {
    if (id === checkId) checking.value = false
  }
}
</script>

<template>
  <div class="mt-1.5 text-xs text-ink-600">
    <button
      type="button"
      class="rounded-sm px-1 py-1.5 font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-60 max-md:min-h-11"
      :disabled="disabled || checking || tooLong || !text.trim()"
      @click="checkDraft"
    >
      {{ checking ? 'Checking draft…' : 'Check English draft' }}
    </button>
    <p v-if="tooLong" class="px-1">The draft check accepts up to 4,000 characters.</p>
    <div role="status" class="px-1">
      <p v-if="result">
        {{ result.positive ? 'Flagged for self-harm-related text' : 'No flag from this model' }}.
        Model score {{ result.score.toFixed(2) }}. This experimental check describes the draft text and runs in your browser.
      </p>
      <p v-else-if="error">{{ error }}</p>
    </div>
  </div>
</template>
