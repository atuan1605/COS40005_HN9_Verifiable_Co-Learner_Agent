// The lecturer page's sections, in header order. The first is the default and needs no query.

export const lecturerTabs = [
  { key: 'students', label: 'Students' },
  { key: 'insights', label: 'Insights' },
  { key: 'editor', label: 'Course editor' },
  { key: 'preview', label: 'Preview' },
  { key: 'settings', label: 'Settings' },
] as const

export type LecturerTab = typeof lecturerTabs[number]['key']

// The tab a `?tab=` query names, or the default for anything else.
export function lecturerTabOf(query: unknown): LecturerTab {
  return lecturerTabs.find(tab => tab.key === query)?.key ?? lecturerTabs[0].key
}
