// Times in a given time zone: the lecturer and Staff review pages show them in the viewer's own
// zone, the staff review's record times in UTC (timeText), and the conversation's day separators
// split a moment with zonedParts. The functions take the zone, so the server can draw UTC and the
// browser redraw in its own zone once it has mounted (see useViewerTimeZone), and the two first
// renders match.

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

// A moment's calendar day and 24-hour clock in the zone given (the runtime's own when none is).
// The one place a moment is split into parts, for stampText and the conversation's day separators.
export interface ZonedParts { year: number, month: number, day: number, hour: number, minute: number }

export function zonedParts(at: Date, timeZone?: string): ZonedParts {
  const parts = new Intl.DateTimeFormat('en-GB', {
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23', timeZone,
  }).formatToParts(at)
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(each => each.type === type)?.value ?? '')
  return { year: part('year'), month: part('month'), day: part('day'), hour: part('hour'), minute: part('minute') }
}

export const twoDigits = (value: number) => String(value).padStart(2, '0')

// "2026-11-17 06:30", for lists where times line up.
export function stampText(value: string, timeZone: string): string {
  const { year, month, day, hour, minute } = zonedParts(new Date(value), timeZone)
  return `${year}-${twoDigits(month)}-${twoDigits(day)} ${twoDigits(hour)}:${twoDigits(minute)}`
}
