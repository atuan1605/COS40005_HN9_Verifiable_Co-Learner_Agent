// The viewer's time zone, for the times on the lecturer and Staff review pages. It is UTC on the
// server and on the browser's first render, so hydration sees the same text, and becomes the
// browser's own zone once the page has mounted.
export function useViewerTimeZone() {
  const timeZone = ref('UTC')
  onMounted(() => {
    timeZone.value = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  })
  return timeZone
}
