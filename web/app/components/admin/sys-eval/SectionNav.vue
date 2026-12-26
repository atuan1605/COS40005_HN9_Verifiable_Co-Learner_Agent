<script setup lang="ts">
import { sysEvalSectionIds } from '#shared/sys-eval'
import type { SysEvalSectionId } from '#shared/sys-eval'
import { sectionLabels } from '~/sys-eval/sections'
import { sysEvalQuery } from '~/sys-eval/route'

// The five sections, each with its own address. On a phone they are five equal cells, icon over label.
defineProps<{ current: SysEvalSectionId }>()
</script>

<template>
  <nav
    aria-label="SysEval sections"
    class="grid grid-cols-5 gap-1 rounded-xl border border-default bg-default p-1 lg:flex lg:w-fit"
  >
    <NuxtLink
      v-for="id in sysEvalSectionIds"
      :key="id"
      :to="{ query: sysEvalQuery({ section: id }) }"
      class="flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-lg text-[0.625rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 sm:text-xs md:min-h-10 md:flex-row md:gap-2 md:px-3 md:text-sm"
      :class="current === id ? 'bg-accent text-on-accent' : 'text-muted hover:bg-elevated hover:text-default'"
      :aria-current="current === id ? 'page' : undefined"
    >
      <UIcon
        :name="sectionLabels[id].icon"
        class="size-5 md:size-4"
        aria-hidden="true"
      />
      <span class="max-w-full truncate">{{ sectionLabels[id].label }}</span>
    </NuxtLink>
  </nav>
</template>
