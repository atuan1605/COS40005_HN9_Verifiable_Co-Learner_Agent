import type { ExtraMaterialStatus } from '../../shared/lecturer'

// What the Course editor says about whether the Teacher can search a file. `statuses` lists the
// published files; null until the server has answered.
export function materialSearch(statuses: readonly ExtraMaterialStatus[] | null, url: string) {
  if (!statuses) return null
  const file = statuses.find(item => item.url === url)
  if (!file) return { text: 'The Teacher agent can search this file after you publish.', detail: '', class: 'text-muted', retry: false }
  if (file.status === 'ready') return { text: 'The Teacher agent can search this file.', detail: '', class: 'text-emerald-800', retry: false }
  return {
    text: 'Teacher agent can\'t search this file yet.',
    detail: file.error ?? 'It may still be getting ready.',
    class: 'text-amber-900',
    retry: true,
  }
}
