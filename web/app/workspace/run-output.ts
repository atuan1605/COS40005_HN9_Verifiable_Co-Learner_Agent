// On a phone the Run output appears below the editor and the pinned Run bar,
// off screen, so a finished Run scrolls it into view. Under reduced motion the
// scroll is instant. On a wider screen the output is already in view.
export function runOutputScroll(screen: { isPhone: boolean, reducedMotion: boolean }): ScrollIntoViewOptions | null {
  if (!screen.isPhone) return null
  return { behavior: screen.reducedMotion ? 'auto' : 'smooth', block: 'nearest' }
}
