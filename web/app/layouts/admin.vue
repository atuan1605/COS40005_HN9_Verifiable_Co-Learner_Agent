<script setup lang="ts">
import AdminHeader from '~/components/admin/AdminHeader.vue'

// The frame every administrator page shares: the header and one constrained column. The header
// stays mounted from page to page, so it reads the staff role once.
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-muted">
    <AdminHeader />
    <main class="phone-safe-bottom mx-auto flex w-full max-w-[90rem] flex-1 flex-col gap-6 p-4 md:p-8">
      <slot />
    </main>
  </div>
</template>
