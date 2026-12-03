// The day and the clock the administrator's pages show for a moment. Every admin page shows UTC,
// so two administrators in different zones read the same time for the same row.

const day = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'UTC' })

// "Mar 1, 2026"; a value that is not a time comes back as it is.
export function dayText(value: string): string {
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : day.format(parsed)
}

// "23:30:05"; empty for a value that is not a time.
export function clockText(value: string): string {
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? '' : clock.format(parsed)
}
