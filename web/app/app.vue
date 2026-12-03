<script setup lang="ts">
const colorMode = useColorMode()
colorMode.preference = 'light'
</script>

<template>
  <UApp>
    <!-- Pages change at once and load inside; this bar only shows when the page's
         own code is still downloading after 200ms. -->
    <NuxtLoadingIndicator color="var(--color-brand-500)" :height="2" :throttle="200" />
    <!-- Only the administrator's pages set a layout today; every other page renders bare. -->
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </UApp>
</template>
