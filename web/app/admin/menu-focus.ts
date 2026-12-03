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
