<script setup lang="ts">
import type { RuleText } from '~/admin/verify-shield-rules'

defineProps<{ rules: readonly RuleText[] }>()
</script>

<template>
  <ul class="divide-y divide-default">
    <li
      v-for="rule in rules"
      :key="rule.id"
      class="flex min-h-14 items-center justify-between gap-4 px-4 py-3 md:px-6"
    >
      <div class="min-w-0">
        <p class="text-sm font-medium text-highlighted">
          {{ rule.name }}
        </p>
        <p class="text-sm text-muted">
          {{ rule.effect }}
        </p>
      </div>
      <UIcon
        name="i-lucide-lock"
        class="size-4 shrink-0 text-muted"
        role="img"
        aria-label="Fixed"
      />
    </li>
  </ul>
</template>
