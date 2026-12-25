import { closeMenuPastPhone, phoneMenuQuery, trappedFocus } from '~/admin/menu-focus'

// The full-screen menu a staff header folds its tabs into below lg (xl for the administrator's), behind a burger button. The
// open menu behaves like a dialog: focus moves to its first link, Tab and Shift+Tab stay among its
// controls and the burger button, the page can't scroll, and Escape or the button returns focus
// to the button. `onToggle` hears each open and close, so the page holding the header can make
// everything below it inert. Any navigation closes the menu, and so does widening the window
// past that, so a menu nobody can see never leaves the page inert. Bind `menu` and `menuButton` as
// template refs.
export function usePhoneMenu(onToggle: (open: boolean) => void, foldedQuery = phoneMenuQuery) {
  const route = useRoute()
  const menuOpen = ref(false)
  const menu = ref<HTMLElement | null>(null)
  const menuButton = ref<HTMLButtonElement | null>(null)
  watch(() => route.fullPath, () => { menuOpen.value = false })

  function closeMenu() {
    menuOpen.value = false
    menuButton.value?.focus()
  }

  function toggleMenu() {
    if (menuOpen.value) closeMenu()
    else menuOpen.value = true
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
    onToggle(open)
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

  let stopWidthWatch: (() => void) | null = null
  onMounted(() => {
    stopWidthWatch = closeMenuPastPhone(window.matchMedia(foldedQuery), () => { menuOpen.value = false })
  })
  onBeforeUnmount(() => {
    stopWidthWatch?.()
    window.removeEventListener('keydown', onKey)
    document.documentElement.style.overflow = ''
    if (menuOpen.value) onToggle(false)
  })

  return { menuOpen, menu, menuButton, closeMenu, toggleMenu }
}
