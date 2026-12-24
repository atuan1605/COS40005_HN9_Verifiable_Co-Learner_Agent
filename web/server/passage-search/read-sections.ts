import { readFile } from 'node:fs/promises'
import type { PassageContent } from './types'

// A file arrives as its path on a developer's machine, or as its bytes on the server.
export async function readSections(source: string | Uint8Array, extension: string, title: string): Promise<PassageContent[]> {
  const read = async () => typeof source === 'string' ? await readFile(source) : Buffer.from(source)
  if (extension === '.pdf') return pdfSections(await read(), title)
  if (extension === '.md' || extension === '.markdown') return markdownSections((await read()).toString('utf8'), title)
  if (extension === '.txt') return [{ text: (await read()).toString('utf8'), section: title, page: null }]
  throw new Error('Unsupported document format. Use PDF, Markdown or text.')
}

function markdownSections(source: string, title: string): PassageContent[] {
  const sections: PassageContent[] = []
  let section = title
  let lines: string[] = []
  let fence = ''
  let canUnderline = false
  const startSection = (heading: string) => {
    sections.push({ text: lines.join('\n'), section, page: null })
    section = heading
    lines = []
  }

  for (const line of source.split(/\r?\n/)) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
    if (marker) {
      const run = marker[1]!
      if (!fence) fence = run
      else if (run[0] === fence[0] && run.length >= fence.length && !marker[2]?.trim()) fence = ''
      lines.push(line)
      canUnderline = false
      continue
    }
    const atx = !fence && line.match(/^ {0,3}#{1,6}\s+(.+)$/)?.[1]?.replace(/\s+#+\s*$/, '').trim()
    const previous = lines.at(-1)?.trim()
    const setext: boolean = canUnderline && Boolean(previous) && /^ {0,3}(=+|-+)\s*$/.test(line)
    if (atx) startSection(atx)
    else if (setext && previous) {
      lines.pop()
      startSection(previous)
    }
    else lines.push(line)
    canUnderline = !fence && !atx && !setext && Boolean(line.trim()) && !/^ {0,3}[-*_]{3,}\s*$/.test(line)
  }
  sections.push({ text: lines.join('\n'), section, page: null })
  return sections
}

async function pdfSections(file: Buffer, title: string): Promise<PassageContent[]> {
  // Run the PDF worker in this thread. pdfjs would otherwise load it from a path beside itself,
  // which the built server does not have; importing it here puts it in the build.
  // @ts-expect-error pdfjs ships no types for its worker.
  const worker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs')
  Object.assign(globalThis, { pdfjsWorker: worker })
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  // A copy: pdfjs takes over the array it is given.
  const task = getDocument({ data: new Uint8Array(file), useSystemFonts: true })
  try {
    const pdf = await task.promise
    type Bookmark = NonNullable<Awaited<ReturnType<typeof pdf.getOutline>>>[number]
    const bookmarks: { page: number, section: string, top: number | null }[] = []
    async function readOutline(items: Bookmark[]) {
      for (const item of items) {
        const destination = typeof item.dest === 'string' ? await pdf.getDestination(item.dest) : item.dest
        const first = destination?.[0]
        if (first !== undefined && first !== null) {
          const page = (typeof first === 'number' ? first : await pdf.getPageIndex(first)) + 1
          const kind = destination?.[1]?.name
          const top = kind === 'XYZ' ? destination?.[3] : kind === 'FitH' ? destination?.[2] : null
          if (page >= 1 && page <= pdf.numPages) bookmarks.push({ page, section: item.title, top: typeof top === 'number' ? top : null })
        }
        await readOutline(item.items)
      }
    }
    await readOutline(await pdf.getOutline() ?? [])
    const sections: PassageContent[] = []
    let section = title
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number)
      const content = (await page.getTextContent()).items
      const changes = bookmarks.filter(bookmark => bookmark.page === number)
        .sort((left, right) => (right.top ?? Infinity) - (left.top ?? Infinity))
      let line = ''
      const flush = () => {
        if (line.trim()) sections.push({ page: number, section, text: line })
        line = ''
      }
      if (bookmarks.length === 0) changes.push(...visibleHeadings(content, number))
      for (const item of content) {
        if (!('str' in item)) continue
        const y = item.transform[5]
        while (changes[0] && (changes[0].top === null || y <= changes[0].top + 1)) {
          flush()
          section = changes.shift()!.section
        }
        line += item.str + (item.hasEOL ? '\n' : ' ')
      }
      flush()
      if (changes.length) section = changes.at(-1)!.section
      page.cleanup()
    }
    return sections
  }
  finally {
    await task.destroy()
  }
}

function visibleHeadings(
  items: readonly ({ str: string, hasEOL: boolean, transform: number[] } | { type: string })[],
  page: number,
) {
  const lines: { text: string, size: number, y: number }[] = []
  let current: typeof lines[number] | undefined
  for (const item of items) {
    if (!('str' in item) || !item.str.trim()) continue
    const y = item.transform[5]!
    const size = Math.round(Math.hypot(item.transform[2] ?? 0, item.transform[3] ?? 0) * 2) / 2
    if (!current || Math.abs(current.y - y) > 1) {
      current = { text: '', size, y }
      lines.push(current)
    }
    current.text += item.str
    current.size = Math.max(current.size, size)
    if (item.hasEOL) current = undefined
  }
  const sizeWeights = new Map<number, number>()
  for (const line of lines) sizeWeights.set(line.size, (sizeWeights.get(line.size) ?? 0) + line.text.length)
  const bodySize = [...sizeWeights].sort((left, right) => right[1] - left[1])[0]?.[0] ?? 0
  if (!bodySize) return []
  return lines.filter(line => line.size >= bodySize * 1.2 && line.text.trim().length <= 120 && /\p{L}/u.test(line.text))
    .map(line => ({ page, section: line.text.trim(), top: line.y }))
    .sort((left, right) => right.top - left.top)
}
