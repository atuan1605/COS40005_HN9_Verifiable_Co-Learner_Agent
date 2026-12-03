<script setup lang="ts">
import SignOutButton from '~/components/SignOutButton.vue'
import { isLecturer } from '~/staff/landing'
import { closeMenuPastPhone, phoneMenuQuery, trappedFocus } from '~/admin/menu-focus'

// The header both administrator pages share: the nav between Decisions and
// Settings, and the switch to the lecturer page for an administrator who also
// lectures.
const route = useRoute()

const pages = [
  { to: '/admin', label: 'Decisions' },
  { to: '/admin/students', label: 'Students' },
  { to: '/admin/access-log', label: 'Staff access log' },
  { to: '/admin/agents', label: 'Agents' },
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

// Below lg the tabs fold into a full-screen menu behind a burger button. The open menu behaves
// like a dialog: focus moves to its first link, Tab and Shift+Tab stay among its controls and the
// burger button, the page behind is inert, and Escape or the button returns focus to the button.
// The header says when the menu opens and closes; the layout that holds the page makes it inert.
const emit = defineEmits<{ menu: [open: boolean] }>()
const menuOpen = ref(false)
const menu = ref<HTMLElement | null>(null)
const menuButton = ref<HTMLButtonElement | null>(null)
watch(() => route.path, () => { menuOpen.value = false })

function closeMenu() {
  menuOpen.value = false
  menuButton.value?.focus()
}

function trapControls(): HTMLElement[] {
  const inside = menu.value ? [...menu.value.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')] : []
  return menuButton.value ? [...inside, menuButton.value] : inside
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    closeMenu()
    return
  }
  if (event.key !== 'Tab') return
  const controls = trapControls()
  const next = trappedFocus({
    count: controls.length,
    current: controls.indexOf(document.activeElement as HTMLElement),
    backwards: event.shiftKey,
  })
  if (next === null) return
  event.preventDefault()
  controls[next]?.focus()
}

watch(menuOpen, async (open) => {
  emit('menu', open)
  if (!import.meta.client) return
  document.documentElement.style.overflow = open ? 'hidden' : ''
  if (open) {
    window.addEventListener('keydown', onKey)
    await nextTick()
    menu.value?.querySelector<HTMLElement>('a[href]')?.focus()
  }
  else {
    window.removeEventListener('keydown', onKey)
  }
})

// The menu is hidden from lg up, so widening the window past lg closes it rather than leave the
// page inert behind a menu nobody can see.
let stopWidthWatch: (() => void) | null = null
onMounted(() => {
  stopWidthWatch = closeMenuPastPhone(window.matchMedia(phoneMenuQuery), () => { menuOpen.value = false })
})
onBeforeUnmount(() => {
  stopWidthWatch?.()
  window.removeEventListener('keydown', onKey)
  document.documentElement.style.overflow = ''
  if (menuOpen.value) emit('menu', false)
})

// The phone menu's own Sign out button uses the same sign-out as the header's icon.
const signOut = useSignOut()
</script>

<template>
  <header
    class="phone-safe-top sticky top-0 z-30 shrink-0 bg-feature text-on-feature shadow-sm">
    <div class="mx-auto flex h-15 w-full max-w-[90rem] items-stretch gap-6 px-4 md:px-8 lg:h-14">
      <p class="flex min-w-0 items-center lg:shrink-0 gap-2.5 text-sm font-semibold tracking-tight">
        <span class="grid size-8 shrink-0 place-items-center rounded-md bg-paper p-0.5">
          <img
            src="/swinburne-fpt-logo.webp"
            alt=""
            width="871"
            height="705"
            class="block h-full w-auto"
          >
        </span>
        <span class="truncate">Verifiable Co-Learner</span>
        <span class="shrink-0 rounded-full bg-feature-line px-2 py-0.5 text-xs font-semibold tracking-normal text-feature-accent uppercase sm:tracking-wide">
          Administrator
        </span>
      </p>

      <span
        class="my-4 hidden w-px shrink-0 bg-feature-line lg:block"
        aria-hidden="true"
      />

      <nav
        aria-label="Administrator"
        class="-ml-3 hidden min-w-0 items-stretch overflow-x-auto lg:flex"
      >
        <NuxtLink
          v-for="item in pages"
          :key="item.to"
          :to="item.to"
          class="relative inline-flex shrink-0 items-center px-3 text-sm font-medium whitespace-nowrap transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-t-full after:transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-feature-accent"
          :class="route.path === item.to ? 'text-on-feature after:bg-feature-accent' : 'text-feature-muted after:bg-transparent hover:text-on-feature hover:after:bg-feature-line'"
          :aria-current="route.path === item.to ? 'page' : undefined"
        >
          {{ item.label }}
        </NuxtLink>
      </nav>

      <div class="ml-auto hidden shrink-0 items-center gap-1 lg:flex">
        <NuxtLink
          v-if="alsoLectures"
          to="/lecturer"
          :class="linkClass"
        >
          Lecturer page
        </NuxtLink>
        <SignOutButton />
      </div>

      <button
        ref="menuButton"
        type="button"
        class="-mr-2 ml-auto inline-flex size-11 shrink-0 items-center justify-center self-center rounded-md text-on-feature transition-colors hover:bg-feature-line lg:hidden"
        :aria-expanded="menuOpen"
        aria-controls="admin-menu"
        :aria-label="menuOpen ? 'Close menu' : 'Open menu'"
        @click="menuOpen ? closeMenu() : (menuOpen = true)"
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
        class="fixed inset-x-0 top-[calc(3.75rem+max(1rem,env(safe-area-inset-top)))] bottom-0 flex flex-col overflow-y-auto border-t border-feature-line bg-feature px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:hidden"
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
