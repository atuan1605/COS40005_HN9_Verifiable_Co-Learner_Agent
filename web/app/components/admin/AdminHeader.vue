<script setup lang="ts">
import { adminMenuQuery } from '~/admin/menu-focus'
import ColorModeToggle from '~/components/ColorModeToggle.vue'
import SignOutButton from '~/components/SignOutButton.vue'
import { isLecturer } from '~/staff/landing'

// The header both administrator pages share: the nav between Decisions and
// Settings, and the switch to the lecturer page for an administrator who also
// lectures.
const route = useRoute()

const pages = [
  { to: '/admin', label: 'Decisions' },
  { to: '/admin/students', label: 'Students' },
  { to: '/admin/access-log', label: 'Staff access log' },
  { to: '/admin/agents', label: 'Agents' },
  { to: '/admin/verify-shield', label: 'VerifyShield' },
  { to: '/admin/security', label: 'Security' },
  { to: '/admin/settings', label: 'Settings' },
] as const

const alsoLectures = ref(false)
onMounted(async () => {
  // A direct $fetch argument makes TypeScript compare every route. Naming the
  // one route this call uses keeps that comparison small.
  const role = (url: string) => $fetch(url as '/api/staff-role')
  alsoLectures.value = await isLecturer(role)
})

const linkClass = 'inline-flex min-h-11 items-center rounded-md px-3 text-sm text-feature-muted transition-colors hover:bg-feature-line hover:text-on-feature focus-visible:outline-2 focus-visible:outline-feature-accent md:min-h-9'

// Below xl the tabs fold into a full-screen menu behind a burger button (`usePhoneMenu`). The
// header says when the menu opens and closes; the layout that holds the page makes it inert.
const emit = defineEmits<{ menu: [open: boolean] }>()
const { menuOpen, menu, menuButton, toggleMenu } = usePhoneMenu(open => emit('menu', open), adminMenuQuery)

// The phone menu's own Sign out button uses the same sign-out as the header's icon.
const signOut = useSignOut()
</script>

<template>
  <header
    class="phone-safe-top sticky top-0 z-30 shrink-0 bg-feature text-on-feature shadow-sm">
    <div class="mx-auto flex h-15 w-full max-w-[90rem] items-stretch gap-6 px-4 md:px-8 lg:h-14 xl:gap-3 2xl:gap-6">
      <p class="flex min-w-0 items-center xl:shrink-0 gap-2.5 text-sm font-semibold tracking-tight">
        <span class="grid size-8 shrink-0 place-items-center rounded-md bg-paper p-0.5">
          <img
            src="/swinburne-fpt-logo.webp"
            alt=""
            width="871"
            height="705"
            class="block h-full w-auto"
          >
        </span>
        <span class="truncate">Verifiable Co-Learner Agent</span>
        <span class="shrink-0 rounded-full bg-feature-line px-2 py-0.5 text-xs font-semibold tracking-normal text-feature-accent uppercase sm:tracking-wide">
          Administrator
        </span>
      </p>

      <span
        class="my-4 hidden w-px shrink-0 bg-feature-line xl:block"
        aria-hidden="true"
      />

      <nav
        aria-label="Administrator"
        class="-ml-3 hidden min-w-0 items-stretch overflow-x-auto xl:flex xl:gap-2"
      >
        <NuxtLink
          v-for="item in pages"
          :key="item.to"
          :to="item.to"
          class="relative inline-flex shrink-0 items-center px-2 text-sm font-medium whitespace-nowrap transition-colors after:absolute after:inset-x-2 2xl:px-3 2xl:after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-t-full after:transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-feature-accent"
          :class="route.path === item.to ? 'text-on-feature after:bg-feature-accent' : 'text-feature-muted after:bg-transparent hover:text-on-feature hover:after:bg-feature-line'"
          :aria-current="route.path === item.to ? 'page' : undefined"
        >
          {{ item.label }}
        </NuxtLink>
      </nav>

      <div class="ml-auto hidden shrink-0 items-center gap-1 xl:flex xl:gap-3">
        <NuxtLink
          v-if="alsoLectures"
          to="/lecturer"
          :class="linkClass"
        >
          Lecturer page
        </NuxtLink>
        <ColorModeToggle tone="feature" />
        <SignOutButton />
      </div>

      <button
        ref="menuButton"
        type="button"
        class="-mr-2 ml-auto inline-flex size-11 shrink-0 items-center justify-center self-center rounded-md text-on-feature transition-colors hover:bg-feature-line xl:hidden"
        :aria-expanded="menuOpen"
        aria-controls="admin-menu"
        :aria-label="menuOpen ? 'Close menu' : 'Open menu'"
        @click="toggleMenu"
      >
        <svg
          viewBox="0 0 24 24"
          class="size-6"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <path
            class="origin-center [transform-box:fill-box] transition-transform duration-200"
            :class="menuOpen ? 'translate-y-[6px] rotate-45' : ''"
            d="M4 6h16"
          />
          <path
            class="transition-opacity duration-150"
            :class="menuOpen ? 'opacity-0' : ''"
            d="M4 12h16"
          />
          <path
            class="origin-center [transform-box:fill-box] transition-transform duration-200"
            :class="menuOpen ? '-translate-y-[6px] -rotate-45' : ''"
            d="M4 18h16"
          />
        </svg>
      </button>
    </div>

    <Transition name="admin-menu">
      <div
        v-if="menuOpen"
        id="admin-menu"
        ref="menu"
        class="fixed inset-x-0 top-[calc(3.75rem+max(1rem,env(safe-area-inset-top)))] md:top-15 lg:top-14 bottom-0 flex flex-col overflow-y-auto border-t border-feature-line bg-feature px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] xl:hidden"
      >
        <nav
          aria-label="Administrator"
          class="flex flex-col"
        >
          <NuxtLink
            v-for="(item, index) in pages"
            :key="item.to"
            :to="item.to"
            class="admin-menu-item flex min-h-14 items-center justify-between border-b border-feature-line px-2 text-lg font-medium transition-colors"
            :class="route.path === item.to ? 'text-on-feature' : 'text-feature-muted hover:text-on-feature'"
            :style="{ '--i': index }"
            :aria-current="route.path === item.to ? 'page' : undefined"
          >
            {{ item.label }}
            <span
              v-if="route.path === item.to"
              class="size-2 rounded-full bg-feature-accent"
              aria-hidden="true"
            />
          </NuxtLink>
        </nav>
        <div class="mt-auto flex flex-col gap-2 pt-6">
          <NuxtLink
            v-if="alsoLectures"
            to="/lecturer"
            class="inline-flex min-h-12 items-center justify-center rounded-md border border-feature-line text-sm font-medium text-on-feature transition-colors hover:bg-feature-line"
          >
            Lecturer page
          </NuxtLink>
          <ColorModeToggle tone="feature" labelled />
          <button
            type="button"
            class="inline-flex min-h-12 items-center justify-center rounded-md bg-paper text-sm font-medium text-ink-900 transition-colors hover:bg-ink-100"
            @click="signOut"
          >
            <UIcon
              name="i-lucide-log-out"
              class="mr-2 size-[18px]"
              aria-hidden="true"
            />
            Sign out
          </button>
        </div>
      </div>
    </Transition>
  </header>
</template>
