<script setup lang="ts">
import { sysEvalQuery } from '~/sys-eval/route'
import type { SysEvalSectionId } from '#shared/sys-eval'

// Marks a rerun and links the run it came from, when that record is still known.
defineProps<{ section: SysEvalSectionId, rerunOf: number | null }>()
</script>

<template>
  <p class="flex flex-wrap items-center gap-x-2 text-sm text-muted">
    <span class="admin-badge plain bg-brand-50 text-brand-700">Rerun</span>
    <NuxtLink
      v-if="rerunOf !== null"
      :to="{ query: sysEvalQuery({ section, tab: 'past', record: rerunOf }) }"
      class="inline-flex min-h-11 items-center text-brand-700 underline decoration-brand-200 underline-offset-4 hover:decoration-current md:min-h-0"
    >
      Open the original run
    </NuxtLink>
  </p>
</template>
