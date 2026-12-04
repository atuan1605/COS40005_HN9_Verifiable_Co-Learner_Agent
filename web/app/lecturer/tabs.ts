// The lecturer page's sections, in header order. The first is the default and needs no query.

export const lecturerTabs = [
  { key: 'students', label: 'Students' },
  { key: 'insights', label: 'Insights' },
  { key: 'editor', label: 'Course editor' },
  { key: 'settings', label: 'Settings' },
] as const

export type LecturerTab = typeof lecturerTabs[number]['key']

// Preview became a view inside the Course editor, so an old `?tab=preview` link opens the editor.
const retiredTabs = new Map<unknown, LecturerTab>([['preview', 'editor']])

// The tab a `?tab=` query names, or the default for anything else.
export function lecturerTabOf(query: unknown): LecturerTab {
  const known = lecturerTabs.find(tab => tab.key === query)?.key
  if (known) return known
  return retiredTabs.get(query) ?? lecturerTabs[0].key
}
