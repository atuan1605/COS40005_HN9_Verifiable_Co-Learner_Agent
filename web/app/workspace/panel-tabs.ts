// The panel tabs follow the WAI-ARIA tabs pattern: Left and Right move between
// tabs and wrap, Home and End jump to the ends. Other keys move nothing.
export function tabAfterKey(key: string, index: number, count: number): number | null {
  if (count <= 0) return null
  switch (key) {
    case 'ArrowRight': return index < 0 ? 0 : (index + 1) % count
    case 'ArrowLeft': return index < 0 ? count - 1 : (index - 1 + count) % count
    case 'Home': return 0
    case 'End': return count - 1
    default: return null
  }
}
