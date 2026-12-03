// A part of a whole as a percentage for the administrator's tiles: "2.1%", with no trailing ".0",
// and a dash when the whole is zero, since nothing ran to fail.
export function rateText(part: number, whole: number): string {
  if (!whole) return '—'
  return `${Number(((part / whole) * 100).toFixed(1))}%`
}
