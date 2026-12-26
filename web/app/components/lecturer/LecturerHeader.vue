<script setup lang="ts">
import ColorModeToggle from '~/components/ColorModeToggle.vue'
import SignOutButton from '~/components/SignOutButton.vue'
import { lecturerHome, lecturerPlaceQuery } from '~/lecturer/place'
import type { StudentFilterValues } from '~/lecturer/student-filters'
import { lecturerTabs, type LecturerTab } from '~/lecturer/tabs'

// The lecturer page's header: the tabs between its sections, the switch to the administrator
// page for a product owner, and sign out. The open tab lives in the URL, so the back button and
// a shared link land on it. Each tab link pushes a history entry and carries the student
// filters to the tabs that use them. Below lg it is one row, the brand and a burger button, and
// the tabs, the Administrator page link and Sign out fold into a full-screen menu, as on the
// administrator's header. Its height is the page's --pinned-header-height, which whatever pins
// below it clears, and the menu opens right under it.
// within: the page is inside the open tab rather than the tab itself (a Staff review opened from
// it), so the tab is marked as the section the reader is in, not as the current page. The profile
// page is in no tab, so it passes null. The links name /lecturer, as other pages show this header.
const props = defineProps<{ tab: LecturerTab | null, filters: StudentFilterValues, within?: boolean }>()
const tabCurrent = (key: LecturerTab) => props.tab === key ? (props.within ? 'true' : 'page') : undefined
const tabQuery = (tab: LecturerTab) => lecturerPlaceQuery({ ...lecturerHome, tab, filters: props.filters })

const productOwner = useProductOwner()

// The header says when the menu opens and closes; the page makes what is under it inert.
const emit = defineEmits<{ menu: [open: boolean] }>()
const { menuOpen, menu, menuButton, toggleMenu } = usePhoneMenu(open => emit('menu', open))
const signOut = useSignOut()
</script>

<template>
  <header class="lecturer-header phone-safe-top sticky top-0 z-30 shrink-0 bg-feature text-on-feature shadow-sm">
    <div class="mx-auto flex h-15 w-full max-w-[90rem] items-stretch gap-6 px-4 md:px-8 lg:h-14">
      <p class="flex min-w-0 items-center gap-2.5 text-sm font-semibold tracking-tight lg:shrink-0">
        <span class="grid size-8 shrink-0 place-items-center rounded-md bg-paper p-0.5">
          <img src="/swinburne-fpt-logo.webp" alt="" width="871" height="705" class="block h-full w-auto">
        </span>
        <span class="truncate">Verifiable Co-Learner Agent</span>
        <span class="shrink-0 rounded-full bg-feature-line px-2 py-0.5 text-[0.625rem] font-semibold tracking-wider text-feature-accent uppercase">
          Lecturer
        </span>
      </p>

      <span class="my-4 hidden w-px shrink-0 bg-feature-line lg:block" aria-hidden="true" />

      <nav aria-label="Lecturer sections" class="-ml-3 hidden min-w-0 items-stretch lg:flex xl:gap-2">
        <NuxtLink
          v-for="item in lecturerTabs"
          :key="item.key"
          :to="{ path: '/lecturer', query: tabQuery(item.key) }"
          class="relative inline-flex shrink-0 items-center px-3 text-sm font-medium whitespace-nowrap transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-t-full after:transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-feature-accent"
          :class="tab === item.key ? 'text-on-feature after:bg-feature-accent' : 'text-feature-muted after:bg-transparent hover:text-on-feature hover:after:bg-feature-line'"
          :aria-current="tabCurrent(item.key)"
        >
          {{ item.label }}
        </NuxtLink>
      </nav>

      <div class="ml-auto hidden shrink-0 items-center gap-1 lg:flex xl:gap-3">
        <NuxtLink
          v-if="productOwner"
          to="/admin"
          class="inline-flex min-h-9 items-center rounded-md px-3 text-sm text-feature-muted transition-colors hover:bg-feature-line hover:text-on-feature"
        >
          Administrator page
        </NuxtLink>
        <NuxtLink
          to="/profile"
          class="inline-flex size-9 items-center justify-center rounded-md text-feature-muted transition-colors hover:bg-feature-line hover:text-on-feature focus-visible:outline-2 focus-visible:outline-feature-accent"
          active-class="bg-feature-line text-on-feature"
          aria-label="Profile"
          title="Profile"
        >
          <UIcon name="i-lucide-circle-user-round" class="size-[18px]" aria-hidden="true" />
        </NuxtLink>
        <ColorModeToggle tone="feature" />
        <SignOutButton />
      </div>

      <button
        ref="menuButton"
        type="button"
        class="-mr-2 ml-auto inline-flex size-11 shrink-0 items-center justify-center self-center rounded-md text-on-feature transition-colors hover:bg-feature-line lg:hidden"
        :aria-expanded="menuOpen"
        aria-controls="lecturer-menu"
        :aria-label="menuOpen ? 'Close menu' : 'Open menu'"
        @click="toggleMenu"
      >
        <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <path class="origin-center [transform-box:fill-box] transition-transform duration-200" :class="menuOpen ? 'translate-y-[6px] rotate-45' : ''" d="M4 6h16" />
          <path class="transition-opacity duration-150" :class="menuOpen ? 'opacity-0' : ''" d="M4 12h16" />
          <path class="origin-center [transform-box:fill-box] transition-transform duration-200" :class="menuOpen ? '-translate-y-[6px] -rotate-45' : ''" d="M4 18h16" />
        </svg>
      </button>
    </div>

    <Transition name="admin-menu">
      <div
        v-if="menuOpen"
        id="lecturer-menu"
        ref="menu"
        class="fixed inset-x-0 top-(--pinned-header-height) bottom-0 flex flex-col overflow-y-auto border-t border-feature-line bg-feature px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:hidden"
      >
        <nav aria-label="Lecturer sections" class="flex flex-col">
          <NuxtLink
            v-for="(item, index) in lecturerTabs"
            :key="item.key"
            :to="{ path: '/lecturer', query: tabQuery(item.key) }"
            class="admin-menu-item flex min-h-14 items-center justify-between border-b border-feature-line px-2 text-lg font-medium transition-colors"
            :class="tab === item.key ? 'text-on-feature' : 'text-feature-muted hover:text-on-feature'"
            :style="{ '--i': index }"
            :aria-current="tabCurrent(item.key)"
          >
            {{ item.label }}
            <span v-if="tab === item.key" class="size-2 rounded-full bg-feature-accent" aria-hidden="true" />
          </NuxtLink>
        </nav>
        <div class="mt-auto flex flex-col gap-2 pt-6">
          <NuxtLink
            v-if="productOwner"
            to="/admin"
            class="inline-flex min-h-12 items-center justify-center rounded-md border border-feature-line text-sm font-medium text-on-feature transition-colors hover:bg-feature-line"
          >
            Administrator page
          </NuxtLink>
          <NuxtLink
            to="/profile"
            class="inline-flex min-h-12 items-center justify-center rounded-md border border-feature-line text-sm font-medium text-on-feature transition-colors hover:bg-feature-line"
          >
            <UIcon name="i-lucide-circle-user-round" class="mr-2 size-[18px]" aria-hidden="true" />
            Profile
          </NuxtLink>
          <ColorModeToggle tone="feature" labelled />
          <button
            type="button"
            class="inline-flex min-h-12 items-center justify-center rounded-md bg-paper text-sm font-medium text-ink-900 transition-colors hover:bg-ink-100"
            @click="signOut"
          >
            <UIcon name="i-lucide-log-out" class="mr-2 size-[18px]" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </div>
    </Transition>
  </header>
</template>
