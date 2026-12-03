<script setup lang="ts">
import AdminHeader from '~/components/admin/AdminHeader.vue'
import VerifyShieldBanner from '~/components/admin/VerifyShieldBanner.vue'

// The frame every administrator page shares: the header, the VerifyShield banner and one
// constrained column. The frame stays mounted from page to page, so the header reads the staff
// role once and the banner reads the VerifyShield setting once per visit. While the header's phone
// menu is open, everything below the header is inert, so only the menu takes focus.
const menuOpen = ref(false)
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-muted">
    <AdminHeader @menu="menuOpen = $event" />
    <main
      :inert="menuOpen"
      class="phone-safe-bottom mx-auto flex w-full max-w-[90rem] flex-1 flex-col gap-6 p-4 md:p-8"
    >
      <VerifyShieldBanner />
      <slot />
    </main>
  </div>
</template>
