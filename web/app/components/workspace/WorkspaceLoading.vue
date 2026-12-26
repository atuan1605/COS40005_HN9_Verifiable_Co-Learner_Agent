<script setup lang="ts">
import LoadingShapes from '../LoadingShapes.vue'
</script>

<template>
  <!-- The workspace's frame while /turn answers: its bar at once, then the course
       menu and the conversation as skeletons in their places, and the loaders
       centred in the working area. -->
  <main
    class="flex h-dvh min-h-0 w-full flex-col overflow-hidden bg-elevated"
    role="status"
    aria-live="polite"
    data-workspace-loading
  >
    <header class="phone-safe-top flex h-14 shrink-0 items-center gap-3 border-b border-default bg-default px-4 md:h-12 md:px-6">
      <img
        src="/swinburne-fpt-logo.webp"
        alt=""
        width="871"
        height="705"
        class="block h-8 w-auto shrink-0"
      >
      <span class="text-sm font-semibold tracking-tight text-highlighted">Verifiable Co-Learner Agent</span>
    </header>
    <div class="page-loading grid min-h-0 flex-1 grid-cols-1 md:grid-cols-2 lg:grid-cols-[17rem_minmax(0,1fr)_22rem]">
      <div class="hidden flex-col gap-3 border-r border-default bg-default p-4 lg:flex" aria-hidden="true">
        <div class="skeleton h-4 w-1/2 rounded" />
        <div v-for="n in 6" :key="n" class="skeleton h-11 rounded-md" />
      </div>
      <div class="flex min-w-0 flex-col items-center justify-center bg-paper px-4 py-6 md:p-8">
        <LoadingShapes label="Opening your workspace" />
      </div>
      <div class="hidden flex-col justify-end gap-3 border-l border-default bg-default p-4 md:flex" aria-hidden="true">
        <div class="skeleton h-14 w-4/5 rounded-lg" />
        <div class="skeleton ml-auto h-10 w-3/5 rounded-lg" />
        <div class="skeleton h-20 w-11/12 rounded-lg" />
        <div class="skeleton mt-2 h-12 rounded-md" />
      </div>
    </div>
  </main>
</template>
