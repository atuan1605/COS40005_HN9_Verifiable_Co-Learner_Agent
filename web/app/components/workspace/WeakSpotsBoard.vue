<script setup lang="ts">
import type { WeakSpotCard } from '#shared/turn'

// The Weak spots layout: every module where mistakes are still open, with the
// exercises and quiz questions they sit on. It only reads; opening a module is
// the same as choosing it on the roadmap.
defineProps<{
  cards: readonly WeakSpotCard[]
  selectingModuleId?: string
}>()

const emit = defineEmits<{
  openModule: [moduleId: string]
}>()
</script>

<template>
  <section aria-labelledby="weak-spots-heading" class="h-full min-h-0 overflow-y-auto bg-ink-50">
    <div class="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6 md:px-8">
      <div class="flex flex-col gap-1">
        <h2 id="weak-spots-heading" class="text-lg leading-6 font-semibold tracking-[-0.3px] text-ink-900">
          Weak spots
        </h2>
        <p class="text-sm/5 text-ink-500 text-pretty">
          Modules where two or more mistakes are still open. A passing submission or a right quiz answer on the same exercise or question clears them.
        </p>
      </div>
      <p v-if="cards.length === 0" class="rounded-lg border border-ink-200 bg-paper px-4 py-6 text-center text-sm text-ink-500">
        None found in your work so far.
      </p>
      <ul v-else class="flex flex-col gap-3">
        <li
          v-for="card in cards"
          :key="card.moduleId"
          class="flex flex-col gap-3 rounded-lg border border-amber-200 bg-paper p-4 shadow-[0_1px_2px_rgb(15_23_42/0.04)] sm:flex-row sm:items-start sm:justify-between"
        >
          <div class="flex min-w-0 flex-col gap-1.5">
            <h3 class="text-sm leading-5 font-semibold text-ink-900 [overflow-wrap:anywhere]">
              {{ card.moduleName }}
            </h3>
            <p class="text-xs leading-4 font-medium text-amber-800">
              {{ card.count }} mistakes still open
            </p>
            <ul class="flex list-disc flex-col gap-1 pl-4 text-xs leading-[18px] text-ink-700">
              <li v-for="target in card.targets" :key="target" class="[overflow-wrap:anywhere]">
                On {{ target }}
              </li>
            </ul>
          </div>
          <UButton
            color="neutral"
            variant="outline"
            size="sm"
            class="min-h-11 shrink-0 justify-center sm:min-h-8"
            :loading="selectingModuleId === card.moduleId"
            @click="emit('openModule', card.moduleId)"
          >
            Open module
          </UButton>
        </li>
      </ul>
    </div>
  </section>
</template>
