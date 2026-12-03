// Client-side paging for the administrator's tables. The page goes back to 1 when one of the
// filters in resetOn changes, and never points past the last page, so deleting a row or
// reloading keeps the administrator where they were.

import { computed, ref, watch, type Ref, type WatchSource } from 'vue'

export function usePager<T>(rows: Ref<readonly T[]>, options: { pageSize?: number, resetOn?: WatchSource[] } = {}) {
  const pageSize = options.pageSize ?? 10
  const page = ref(1)
  const total = computed(() => rows.value.length)
  const pageCount = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
  const pageRows = computed(() => rows.value.slice((page.value - 1) * pageSize, page.value * pageSize))
  if (options.resetOn?.length) watch(options.resetOn, () => { page.value = 1 })
  watch(pageCount, (count) => { if (page.value > count) page.value = count })
  return { page, pageSize, total, pageCount, pageRows }
}

// 1 2 3 … 10: the first and last page, and the current page with its neighbours; null is a gap.
export function pageItems(page: number, pageCount: number): (number | null)[] {
  const wanted = new Set([1, pageCount, page - 1, page, page + 1])
  const numbers = [...wanted].filter(n => n >= 1 && n <= pageCount).sort((x, y) => x - y)
  const items: (number | null)[] = []
  for (const n of numbers) {
    const before = items.at(-1)
    if (typeof before === 'number' && n - before === 2) items.push(before + 1)
    else if (typeof before === 'number' && n - before > 2) items.push(null)
    items.push(n)
  }
  return items
}

// Whether every word typed into a search box appears somewhere in the row's texts.
export function matchesSearch(query: string, texts: readonly (string | null | undefined)[]): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const haystack = texts.filter(Boolean).join(' ').toLowerCase()
  return words.every(word => haystack.includes(word))
}
