// Times on the lecturer and Staff review pages, in the viewer's own time zone. The functions take the
// zone, so the server can draw UTC and the browser redraw in its own zone once it has mounted
// (see useViewerTimeZone), and the two first renders match.

const utcZones = new Set(['UTC', 'Etc/UTC', 'Etc/GMT', 'GMT'])

function zonePart(timeZone: string, at: Date, timeZoneName: 'longGeneric' | 'shortOffset'): string {
  return new Intl.DateTimeFormat('en', { timeZone, timeZoneName })
    .formatToParts(at)
    .find(part => part.type === 'timeZoneName')?.value ?? timeZone
}

// The zone as a reader names it, with its offset on the day given: "Indochina Time (GMT+7)".
export function zoneText(timeZone: string, at: Date = new Date()): string {
  if (utcZones.has(timeZone)) return 'UTC'
  return `${zonePart(timeZone, at, 'longGeneric')} (${zonePart(timeZone, at, 'shortOffset')})`
}

// "Nov 17, 2026, 6:30 AM".
export function dateTimeText(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(value))
}

// "2026-11-17 06:30", for lists where times line up.
export function stampText(value: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone,
  }).formatToParts(new Date(value))
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(each => each.type === type)!.value
  return `${part('year')}-${part('month')}-${part('day')} ${part('hour')}:${part('minute')}`
}
