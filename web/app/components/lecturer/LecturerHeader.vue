<script setup lang="ts">
import { isProductOwner } from '~/staff/landing'
import { lecturerTabs, type LecturerTab } from '~/lecturer/tabs'

// The lecturer page's header: the tabs between its sections, the switch to the administrator
// page for a product owner, and sign out as an icon. The open tab lives in the URL, so the back
// button and a shared link land on it.
defineProps<{ tab: LecturerTab }>()

const productOwner = ref(false)
onMounted(async () => {
  // Naming the one route this call uses keeps TypeScript's route comparison small.
  const role = (url: string) => $fetch(url as '/api/staff-role')
  productOwner.value = await isProductOwner(role)
})

const signOut = useSignOut()
</script>

<template>
  <header class="phone-safe-top sticky top-0 z-30 shrink-0 bg-feature text-on-feature shadow-sm">
    <div class="mx-auto flex w-full max-w-[90rem] flex-wrap items-stretch gap-x-6 px-4 md:px-8 lg:h-14 lg:flex-nowrap">
      <p class="flex h-14 min-w-0 shrink-0 items-center gap-2.5 text-sm font-semibold tracking-tight">
        <span class="grid size-8 shrink-0 place-items-center rounded-md bg-paper p-0.5">
          <img src="/swinburne-fpt-logo.webp" alt="" width="871" height="705" class="block h-full w-auto">
        </span>
        <span class="truncate">Verifiable Co-Learner</span>
        <span class="shrink-0 rounded-full bg-feature-line px-2 py-0.5 text-[0.625rem] font-semibold tracking-wider text-feature-accent uppercase">
          Lecturer
        </span>
      </p>

      <span class="my-4 hidden w-px shrink-0 bg-feature-line lg:block" aria-hidden="true" />

      <!-- Below lg the tabs take their own row and scroll sideways, so every one stays one tap away. -->
      <nav
        aria-label="Lecturer sections"
        class="order-last -mx-4 flex h-12 w-[calc(100%+2rem)] items-stretch overflow-x-auto border-t border-feature-line px-1 lg:order-none lg:mx-0 lg:-ml-3 lg:h-auto lg:w-auto lg:border-t-0 lg:px-0"
      >
        <NuxtLink
          v-for="item in lecturerTabs"
          :key="item.key"
          :to="{ query: item.key === lecturerTabs[0].key ? {} : { tab: item.key } }"
          class="relative inline-flex shrink-0 items-center px-3 text-sm font-medium whitespace-nowrap transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-t-full after:transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-feature-accent"
          :class="tab === item.key ? 'text-on-feature after:bg-feature-accent' : 'text-feature-muted after:bg-transparent hover:text-on-feature hover:after:bg-feature-line'"
          :aria-current="tab === item.key ? 'page' : undefined"
        >
          {{ item.label }}
        </NuxtLink>
      </nav>

      <div class="ml-auto flex h-14 shrink-0 items-center gap-1">
        <NuxtLink
          v-if="productOwner"
          to="/admin"
          class="inline-flex min-h-11 items-center rounded-md px-3 text-sm text-feature-muted transition-colors hover:bg-feature-line hover:text-on-feature md:min-h-9"
        >
          Administrator page
        </NuxtLink>
        <button
          type="button"
          class="group relative inline-flex size-11 items-center justify-center rounded-md text-feature-muted transition-colors hover:bg-feature-line hover:text-on-feature focus-visible:outline-2 focus-visible:outline-feature-accent md:size-9"
          aria-label="Sign out"
          @click="signOut"
        >
          <UIcon name="i-lucide-log-out" class="size-[18px] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          <span
            class="pointer-events-none absolute top-full right-0 mt-2 rounded-md bg-ink-950 px-2 py-1 text-xs whitespace-nowrap text-on-feature opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
            aria-hidden="true"
          >Sign out</span>
        </button>
      </div>
    </div>
  </header>
</template>
