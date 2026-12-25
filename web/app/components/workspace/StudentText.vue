<script setup lang="ts">
// The words of a student's message, with the `/find` of a Find set apart. Shared by the
// student's conversation panel and the staff conversation page.
import { splitFind } from '~/workspace/find'
import { findChipClass } from '~/workspace/message-style'

const props = defineProps<{ text: string }>()
const find = computed(() => splitFind(props.text))
</script>

<template>
  <!-- One line, so no space comes between the command and the question. -->
  <p><template v-if="find"><span :class="findChipClass" data-find-command>{{ find.command }}</span>{{ find.rest }}</template><template v-else>{{ text }}</template></p>
</template>
