// Where Tab or Shift+Tab sends focus inside the open phone menu, which behaves like a dialog.
// `current` is the index of the focused control among the menu's controls, or -1 when focus is
// outside the menu. Null leaves the move to the browser, which already stays inside.
export function trappedFocus(move: { count: number, current: number, backwards: boolean }): number | null {
  const { count, current, backwards } = move
  if (count === 0) return null
  const last = count - 1
  if (current < 0) return backwards ? last : 0
  if (backwards && current === 0) return last
  if (!backwards && current === last) return 0
  return null
}

// Below Tailwind's lg the lecturer header's tabs fold into the phone menu.
export const phoneMenuQuery = '(width < 64rem)'
// The administrator's header has more tabs, so it folds below xl.
export const adminMenuQuery = '(width < 80rem)'

export interface MenuMedia {
  addEventListener(type: 'change', listener: (event: { matches: boolean }) => void): void
  removeEventListener(type: 'change', listener: (event: { matches: boolean }) => void): void
}

// Closes the menu whenever the window widens past the menu's breakpoint, so a menu hidden while open never leaves the
// page behind it inert and unscrollable. Returns the call that stops listening.
export function closeMenuPastPhone(media: MenuMedia, close: () => void): () => void {
  const onChange = (event: { matches: boolean }) => {
    if (!event.matches) close()
  }
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}
