<script setup lang="ts">
import 'pdfjs-dist/web/pdf_viewer.css'

// A PDF drawn page by page on canvases, since a phone browser will not show one inside a page.
// A text layer lies over each page, so its words can be selected and quoted.
const props = defineProps<{
  src: string
  // The page to show first. A new object asks again, also for the same page.
  openAt?: { page: number } | null
}>()

const emit = defineEmits<{
  // The asked page is drawn: whoever scrolls the pages brings it into view.
  showPage: [sheet: HTMLElement]
}>()

const host = ref<HTMLElement | null>(null)
const status = ref<'loading' | 'ready' | 'failed'>('loading')
let alive = true
let width = 0
let generation = 0
let observer: ResizeObserver | undefined
// The asked page, until it has been shown.
let wanted: number | null = null

// Pages are drawn one after another and put in the document together, so a page's
// place is only right once all of them are there.
async function showWantedPage() {
  await nextTick()
  const target = host.value
  // A hidden viewer has no places to scroll to; it is tried again when it shows.
  if (!alive || wanted === null || status.value !== 'ready' || !target?.getClientRects().length) return
  const sheet = target.children[Math.min(wanted, target.children.length) - 1]
  wanted = null
  if (sheet instanceof HTMLElement) emit('showPage', sheet)
}

watch(() => props.openAt, (openAt) => {
  wanted = openAt?.page ?? null
  void showWantedPage()
}, { immediate: true })

async function draw() {
  const target = host.value
  if (!target || !width) return
  const mine = ++generation
  const stale = () => !alive || mine !== generation
  let task: { destroy: () => Promise<void> } | undefined
  try {
    const [pdfjs, worker] = await Promise.all([
      import('pdfjs-dist/legacy/build/pdf.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    ])
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default
    const loading = pdfjs.getDocument({ url: props.src })
    task = loading
    const pdf = await loading.promise
    const sheets: HTMLElement[] = []
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number)
      if (stale()) return
      const scale = Math.min(width, 820) / page.getViewport({ scale: 1 }).width
      const viewport = page.getViewport({ scale })
      const sharpness = window.devicePixelRatio || 1

      const sheet = document.createElement('div')
      sheet.className = 'relative mx-auto bg-paper shadow-[0_2px_8px_rgba(15,23,42,0.12)]'
      sheet.style.width = `${viewport.width}px`
      sheet.style.height = `${viewport.height}px`
      sheet.style.setProperty('--total-scale-factor', String(scale))
      sheet.style.setProperty('--scale-round-x', '1px')
      sheet.style.setProperty('--scale-round-y', '1px')

      const canvas = document.createElement('canvas')
      canvas.width = Math.floor(viewport.width * sharpness)
      canvas.height = Math.floor(viewport.height * sharpness)
      canvas.className = 'block size-full'
      const text = document.createElement('div')
      text.className = 'textLayer'
      sheet.append(canvas, text)
      sheets.push(sheet)

      await page.render({ canvas, viewport, transform: [sharpness, 0, 0, sharpness, 0, 0] }).promise
      await new pdfjs.TextLayer({ textContentSource: await page.getTextContent(), container: text, viewport }).render()
    }
    if (stale()) return
    target.replaceChildren(...sheets)
    status.value = 'ready'
    void showWantedPage()
  }
  catch {
    if (!stale()) status.value = 'failed'
  }
  finally {
    void task?.destroy()
  }
}

onMounted(() => {
  // Pages are drawn to the column's width, again when it changes.
  observer = new ResizeObserver(([entry]) => {
    const next = Math.floor(entry!.contentRect.width)
    if (!next) return
    if (next === width) return void showWantedPage()
    width = next
    void draw()
  })
  observer.observe(host.value!)
})

onBeforeUnmount(() => {
  alive = false
  observer?.disconnect()
})
</script>

<template>
  <div class="min-w-0">
    <p v-if="status === 'loading'" role="status" class="py-8 text-center text-sm text-ink-500">
      Opening the document…
    </p>
    <p v-else-if="status === 'failed'" role="alert" class="py-8 text-center text-sm text-rose-700">
      This document could not be shown. Download it instead.
    </p>
    <div ref="host" class="flex min-w-0 flex-col gap-4" data-quote-source="materials" />
  </div>
</template>
