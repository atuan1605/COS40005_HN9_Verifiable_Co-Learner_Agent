import { dateTimeText } from './local-time'

// A record's time as the staff review writes it: dateTimeText in UTC.
export function timeText(value: string | null): string {
  return value ? dateTimeText(value, 'UTC') : 'Before times were kept'
}
