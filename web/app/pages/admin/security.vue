<script setup lang="ts">
import { securityRedirectQuery } from '~/sys-eval/route'

// The Security page is now SysEval's Security section. Old links, with their tab or record, still
// open there.
definePageMeta({
  redirect: to => ({ path: '/admin/sys-eval', query: securityRedirectQuery(to.query) }),
})
</script>

<template>
  <div />
</template>
