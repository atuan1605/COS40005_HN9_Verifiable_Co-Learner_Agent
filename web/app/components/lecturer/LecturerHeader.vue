<script setup lang="ts">
import SignOutButton from '~/components/SignOutButton.vue'
import { isProductOwner } from '~/staff/landing'
import { lecturerHome, lecturerPlaceQuery } from '~/lecturer/place'
import type { StudentFilterValues } from '~/lecturer/student-filters'
import { lecturerTabs, type LecturerTab } from '~/lecturer/tabs'

// The lecturer page's header: the tabs between its sections, the switch to the administrator
// page for a product owner, and sign out. The open tab lives in the URL, so the back button and
// a shared link land on it. Each tab link pushes a history entry and carries the student
// filters to the tabs that use them. Below lg it is two rows: the brand, which truncates, with
// Sign out, then the tab row, which ends with the Administrator page link. Its height is the
// page's --pinned-header-height, which whatever pins below it clears.
const props = defineProps<{ tab: LecturerTab, filters: StudentFilterValues }>()
const tabQuery = (tab: LecturerTab) => lecturerPlaceQuery({ ...lecturerHome, tab, filters: props.filters })

// Below lg the tab row scrolls sideways; the open tab is scrolled into it, so a deep link to
// Settings doesn't open with its tab off the edge.
const tabRow = ref<HTMLElement>()
function showOpenTab() {
  tabRow.value?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
watch(() => props.tab, () => nextTick(showOpenTab))

const productOwner = ref(false)
onMounted(async () => {
  showOpenTab()
  // Naming the one route this call uses keeps TypeScript's route comparison small.
  const role = (url: string) => $fetch(url as '/api/staff-role')
  productOwner.value = await isProductOwner(role)
})

</script>

<template>
  <header class="lecturer-header phone-safe-top sticky top-0 z-30 shrink-0 bg-feature text-on-feature shadow-sm">
    <div class="mx-auto flex w-full max-w-[90rem] flex-wrap items-stretch gap-x-3 px-4 md:px-8 lg:h-14 lg:flex-nowrap lg:gap-x-6">
      <p class="flex h-14 min-w-0 flex-1 items-center gap-2.5 text-sm font-semibold tracking-tight lg:flex-none lg:shrink-0">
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
        ref="tabRow"
        aria-label="Lecturer sections"
        class="lecturer-tabs order-last -mx-4 flex h-12 w-[calc(100%+2rem)] items-stretch overflow-x-auto border-t border-feature-line px-1 lg:order-none lg:mx-0 lg:-ml-3 lg:h-auto lg:w-auto lg:border-t-0 lg:px-0"
      >
        <NuxtLink
          v-for="item in lecturerTabs"
          :key="item.key"
          :to="{ query: tabQuery(item.key) }"
          class="relative inline-flex shrink-0 items-center px-3 text-sm font-medium whitespace-nowrap transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-t-full after:transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-feature-accent"
          :class="tab === item.key ? 'text-on-feature after:bg-feature-accent' : 'text-feature-muted after:bg-transparent hover:text-on-feature hover:after:bg-feature-line'"
          :aria-current="tab === item.key ? 'page' : undefined"
        >
          {{ item.label }}
        </NuxtLink>
        <template v-if="productOwner">
          <span class="mx-1 my-3 w-px shrink-0 bg-feature-line lg:hidden" aria-hidden="true" />
          <NuxtLink
            to="/admin"
            class="inline-flex shrink-0 items-center px-3 text-sm font-medium whitespace-nowrap text-feature-muted transition-colors hover:text-on-feature focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-feature-accent lg:hidden"
          >
            Administrator page
          </NuxtLink>
        </template>
      </nav>

      <div class="ml-auto flex h-14 shrink-0 items-center gap-1 max-lg:-mr-3">
        <NuxtLink
          v-if="productOwner"
          to="/admin"
          class="hidden min-h-11 items-center rounded-md px-3 text-sm text-feature-muted transition-colors hover:bg-feature-line hover:text-on-feature lg:inline-flex lg:min-h-9"
        >
          Administrator page
        </NuxtLink>
        <SignOutButton />
      </div>
    </div>
  </header>
</template>
