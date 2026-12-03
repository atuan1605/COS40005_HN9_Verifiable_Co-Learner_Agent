<script setup lang="ts">
import type { RoadmapModule } from '#shared/turn'
import { courseProgress } from '#shared/course-progress'
import { arrangementScale, avoid, connectors, readLegacyArrangement, defaultArrangement, fittedModuleWidth, fitView, mergeArrangement, placeCard, pointAt, sizeClassOf, spread, type Arrangement, type Box, type Connector, type Point, type Size } from '~/mindmap/arrangement'
import { phoneMediaQuery } from '~/workspace/phone-panel'

interface CanvasNote {
  id: string
  title: string
  colour: string
  x: number
  y: number
  moduleId: string
  moduleName: string
}

const props = defineProps<{
  modules: RoadmapModule[]
  course: string
  studentId: string
  masteryThreshold: number
  pendingModuleId?: string
  // The module a select turn is opening, marked busy for assistive tech.
  selectingModuleId?: string
  saveError?: string
  positions?: readonly { moduleId: string, x: number, y: number }[]
  notes?: readonly CanvasNote[]
  noteLinks?: readonly { id: string, fromNoteId: string, toNoteId: string }[]
  selectedNoteId?: string
  // The floating Notes panel is open over the map's right edge.
  panelOpen?: boolean
}>()

const emit = defineEmits<{
  selectModule: [moduleId: string]
  clearSelection: []
  prefetchModule: [moduleId: string]
  moved: [moduleId: string, point: Point]
  importLocal: [arrangement: Arrangement]
  resetArrangement: []
  noteMoved: [noteId: string, point: Point]
  selectNote: [noteId: string]
}>()

function onHover(event: PointerEvent, module: RoadmapModule) {
  if (event.pointerType !== 'mouse' || module.state === 'closed') return
  emit('prefetchModule', module.id)
}

const clickSlop = 4
const nudgeStep = 16
const nudgeLeap = 48
const minZoom = 0.4
const maxZoom = 2
const zoomStep = 1.2

const canvasEl = ref<HTMLElement | null>(null)
const labelEl = ref<HTMLElement | null>(null)
const footerEl = ref<HTMLElement | null>(null)
const canvasSize = ref<Size | null>(null)
const cardSizes = ref<Record<string, Size>>({})
const obstacles = ref<Box[]>([])
const savedArrangement = ref<Arrangement>({})

watch(() => props.positions, (positions) => {
  savedArrangement.value = Object.fromEntries((positions ?? []).map(position => [position.moduleId, { x: position.x, y: position.y }]))
}, { immediate: true })
const dragPoint = ref<{ id: string, point: Point } | null>(null)
const selectedId = ref<string | null>(null)
// The view: the arrangement lives in world pixels, the canvas shows it scaled then shifted.
const zoom = ref(1)
const pan = ref<Point>({ x: 0, y: 0 })
let panGesture: { pointerId: number, startX: number, startY: number, originX: number, originY: number } | null = null
let pinch: { distance: number, midpoint: Point } | null = null
const cardEls = new Map<string, HTMLElement>()
let observer: ResizeObserver | undefined

interface Gesture {
  id: string
  pointerId: number
  handle: HTMLElement
  startX: number
  startY: number
  offsetX: number
  offsetY: number
  dragged: boolean
}

let gesture: Gesture | null = null
let swallowClick = false

// On a phone the map is a fixed path: the course runs top to bottom at full size,
// cards cannot be dragged, and the view opens on the current module. The student
// pans and pinches to look around; their saved desktop arrangement is untouched.
const isPhone = ref(false)
let phoneQuery: MediaQueryList | undefined
let centred = false
const phonePath = { top: 76, gap: 36, edge: 16, swing: 56 }

function onPhoneChange() {
  isPhone.value = phoneQuery?.matches ?? false
  centred = false
  cancelGesture()
  cancelNoteGesture()
  resetView()
}

// Notes hang under their module, so each step leaves room for them.
function phoneBoxes(canvas: Size): Record<string, Box> {
  const notesPerModule = new Map<string, number>()
  for (const note of props.notes ?? []) notesPerModule.set(note.moduleId, (notesPerModule.get(note.moduleId) ?? 0) + 1)
  const placedBoxes: Record<string, Box> = {}
  let top = phonePath.top
  props.modules.forEach(({ id }, index) => {
    const size = cardSizes.value[id]
    if (!size) return
    // A gentle zig-zag around the centre line, kept on screen at zoom 1.
    const centre = (canvas.width - size.width) / 2
    const swing = Math.min(phonePath.swing, Math.max(0, centre - phonePath.edge))
    const x = centre + (index % 2 === 0 ? -swing : swing)
    placedBoxes[id] = { x, y: top, width: size.width, height: size.height }
    const notes = notesPerModule.get(id) ?? 0
    top += size.height + phonePath.gap + (notes > 0 ? 20 + notes * (noteCard.height + 16) - 16 : 0)
  })
  return placedBoxes
}

// Puts the current module (or the first one) a little above the middle of the canvas.
function centreOnCurrent() {
  const canvas = canvasSize.value
  const target = props.modules.find(module => module.current) ?? props.modules[0]
  const box = target ? settledBoxes.value[target.id] : undefined
  if (!canvas || !box) return
  zoom.value = 1
  pan.value = {
    x: Math.round(canvas.width / 2 - (box.x + box.width / 2)),
    y: Math.round(canvas.height * 0.4 - (box.y + box.height / 2)),
  }
}

// The path walked is drawn solid and in colour; the path ahead stays faint, and
// dashed where it is still locked, so progress reads even in grayscale.
const stroke = {
  mastered: 'var(--color-emerald-500)',
  current: 'var(--color-brand-500)',
  open: 'var(--color-roadmap-line)',
  closed: 'var(--color-roadmap-line)',
} as const

function lineStyle(line: Connector) {
  const walked = line.kind === 'mastered' || line.kind === 'current'
  return {
    stroke: stroke[line.kind],
    strokeOpacity: walked ? 1 : 0.35,
    strokeWidth: (walked ? 2 : 1) + (highlighted(line) ? 1 : 0),
    strokeDasharray: line.kind === 'closed' ? '5 5' : undefined,
  }
}

const progressSummary = computed(() => courseProgress(props.modules))

// Calculate the starting positions together, even for cards that have moved.
// Otherwise a card can slide into a gap during a nudge and block that move.
const settledBoxes = computed(() => {
  const canvas = canvasSize.value
  if (!canvas) return {}
  if (isPhone.value) return phoneBoxes(canvas)

  const defaults = defaultArrangement(props.modules.map(module => module.id), canvas)
  const points = mergeArrangement(defaults, savedArrangement.value)
  const measured = props.modules.flatMap(({ id }) => {
    const size = cardSizes.value[id]
    const point = defaults[id]
    if (!size || !point) return []
    return [{ id, size, box: avoid(placeCard(point, size, canvas), obstacles.value, canvas) }]
  })
  const starting = spread(measured.map(card => card.box), canvas, 12, obstacles.value)
  const still = []
  const moved = []
  for (const [index, card] of measured.entries()) {
    const saved = points[card.id]
    if (saved && card.id in savedArrangement.value) {
      moved.push({ id: card.id, box: placeCard(saved, card.size, canvas) })
    }
    else {
      still.push({ id: card.id, box: starting[index] ?? card.box })
    }
  }

  // Moved cards may lie beyond the starting board and only avoid other cards.
  const ordered = [...still, ...moved]
  const settled = spread(ordered.map(card => card.box), canvas, 12, [], false)
  const placedBoxes: Record<string, Box> = {}
  ordered.forEach(({ id }, index) => {
    const box = settled[index]
    if (box) placedBoxes[id] = box
  })
  return placedBoxes
})

// While a card is dragged it follows the pointer exactly and nothing else moves.
const boxes = computed(() => {
  const settled = settledBoxes.value
  const canvas = canvasSize.value
  const dragging = dragPoint.value
  const size = dragging ? cardSizes.value[dragging.id] : undefined
  if (!canvas || !dragging || !size || !(dragging.id in settled)) return settled
  return { ...settled, [dragging.id]: placeCard(dragging.point, size, canvas) }
})

const lines = computed(() => connectors(props.modules, boxes.value))
const noteCard: Size = { width: 184, height: 76 }
const noteDrag = ref<{ id: string, point: Point } | null>(null)
const noteStroke: Record<string, string> = {
  ink: 'var(--color-ink-700)',
  brand: 'var(--color-brand-600)',
  sky: 'var(--color-sky-500)',
  emerald: 'var(--color-emerald-500)',
  amber: 'var(--color-amber-400)',
  rose: 'var(--color-rose-500)',
  purple: 'var(--color-purple-500)',
}
const noteSurface: Record<string, string> = {
  ink: 'border-ink-300 bg-ink-100',
  brand: 'border-brand-200 bg-brand-50',
  sky: 'border-sky-200 bg-sky-50',
  emerald: 'border-emerald-200 bg-emerald-50',
  amber: 'border-amber-200 bg-amber-50',
  rose: 'border-rose-200 bg-rose-50',
  purple: 'border-purple-200 bg-purple-50',
}

function boardPoint(note: CanvasNote): boolean {
  return Number.isFinite(note.x) && Number.isFinite(note.y) && Math.abs(note.x) <= 5 && Math.abs(note.y) <= 5
}

const noteBoxes = computed(() => {
  const canvas = canvasSize.value
  if (!canvas) return {} as Record<string, Box>
  const placedNotes: Record<string, Box> = {}
  const beside = new Map<string, number>()
  for (const note of props.notes ?? []) {
    let point: Point
    if (boardPoint(note) && !isPhone.value) {
      point = { x: note.x, y: note.y }
    }
    else {
      const moduleBox = boxes.value[note.moduleId]
      if (!moduleBox) continue
      const index = beside.get(note.moduleId) ?? 0
      beside.set(note.moduleId, index + 1)
      point = pointAt(moduleBox.x, moduleBox.y + moduleBox.height + 20 + index * (noteCard.height + 16), noteCard, canvas)
    }
    const dragging = noteDrag.value
    placedNotes[note.id] = placeCard(dragging?.id === note.id ? dragging.point : point, noteCard, canvas)
  }
  return placedNotes
})

const noteLines = computed(() => {
  const links: { id: string, path: string, stroke: string }[] = []
  const join = (from: Box, to: Box): string => {
    const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 }
    const end = { x: to.x + to.width / 2, y: to.y + to.height / 2 }
    return `M ${Math.round(start.x)} ${Math.round(start.y)} L ${Math.round(end.x)} ${Math.round(end.y)}`
  }
  const strokeOf = (colour: string): string => noteStroke[colour] ?? 'var(--color-brand-600)'
  for (const note of props.notes ?? []) {
    const from = noteBoxes.value[note.id]
    const to = boxes.value[note.moduleId]
    if (!from || !to) continue
    links.push({ id: note.id, path: join(from, to), stroke: strokeOf(note.colour) })
  }
  for (const link of props.noteLinks ?? []) {
    const from = noteBoxes.value[link.fromNoteId]
    const to = noteBoxes.value[link.toNoteId]
    if (!from || !to) continue
    const colour = props.notes?.find(note => note.id === link.fromNoteId)?.colour ?? 'brand'
    links.push({ id: link.id, path: join(from, to), stroke: strokeOf(colour) })
  }
  return links
})

function notePlacement(id: string) {
  const box = noteBoxes.value[id]
  if (!box) return { visibility: 'hidden' as const }
  return {
    visibility: 'visible' as const,
    width: `${noteCard.width}px`,
    height: `${noteCard.height}px`,
    transform: `translate(${Math.round(box.x)}px, ${Math.round(box.y)}px)`,
  }
}
const placed = computed(() => props.modules.every(module => boxes.value[module.id]))

watch(placed, (ready) => {
  if (!ready || !isPhone.value || centred) return
  centred = true
  centreOnCurrent()
}, { flush: 'post' })

const cardScale = computed(() => {
  const canvas = canvasSize.value
  if (!canvas || isPhone.value) return 1
  return arrangementScale(canvas, props.modules.length)
})

function bindCard(id: string, element: unknown) {
  if (element instanceof HTMLElement) {
    cardEls.set(id, element)
    observer?.observe(element)
    return
  }
  const previous = cardEls.get(id)
  if (previous) observer?.unobserve(previous)
  cardEls.delete(id)
}

// The Notes panel floats over the map, so it is not an obstacle: opening it
// never moves a card.
function obstacleElements(): HTMLElement[] {
  const panels: HTMLElement[] = []
  if (labelEl.value) panels.push(labelEl.value)
  if (footerEl.value) panels.push(footerEl.value)
  return panels
}

function measure() {
  const canvas = canvasEl.value
  if (!canvas) return
  const rect = canvas.getBoundingClientRect()
  if (rect.width === 0 || rect.height === 0) return
  const sizes: Record<string, Size> = {}
  for (const [id, element] of cardEls) {
    const box = element.getBoundingClientRect()
    if (box.width === 0 || box.height === 0) continue
    sizes[id] = { width: box.width / zoom.value, height: box.height / zoom.value }
  }
  const blocks: Box[] = []
  for (const element of obstacleElements()) {
    observer?.observe(element)
    const box = element.getBoundingClientRect()
    if (box.width === 0 || box.height === 0) continue
    blocks.push({
      x: box.left - rect.left,
      y: box.top - rect.top,
      width: box.width,
      height: box.height,
    })
  }
  const nextCanvas = { width: rect.width, height: rect.height }
  canvasSize.value = nextCanvas
  cardSizes.value = sizes
  obstacles.value = blocks
}

// Hidden until measured, so a card never appears at the origin and then jumps.
function placement(id: string) {
  const box = boxes.value[id]
  const size = cardSizes.value[id]
  if (!box || !size) return { visibility: 'hidden' as const }
  const scale = cardScale.value
  const canvas = canvasSize.value
  const fitted = canvas ? fittedModuleWidth(canvas, props.modules.length) : size.width
  const zoomed = scale < 0.999
  const settled = !zoomed || size.width <= fitted + 8
  // zoom scales the translate too, so the stored offset is in unzoomed pixels.
  const left = zoomed ? box.x / scale : box.x
  const top = zoomed ? box.y / scale : box.y
  return {
    visibility: settled ? 'visible' as const : 'hidden' as const,
    ...(zoomed ? { zoom: scale } : {}),
    transform: `translate(${Math.round(left)}px, ${Math.round(top)}px)`,
  }
}

function cardClass(module: RoadmapModule): string {
  // Selection is drawn by the card's own border and halo, never a second frame
  // around it: an outline outside the current card's glow read as a box in a box.
  const selected = selectedId.value === module.id
  // A dragged card trades its resting shadow for a deeper one and stops easing.
  if (dragging(module.id)) {
    const width = module.current ? 'w-[232px]' : 'w-[208px]'
    const border = module.current ? 'border-brand-600' : selected ? 'border-brand-400' : 'border-ink-300'
    return `${width} border ${border} bg-paper shadow-[0_2px_4px_rgba(15,23,42,0.06),0_20px_40px_-12px_rgba(15,23,42,0.28)]`
  }
  const motion = ' transition-[translate,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 active:translate-y-0'
  if (module.current) {
    return `w-[232px] border border-brand-600 bg-paper shadow-[0_0_0_4px_color-mix(in_oklab,var(--color-brand-600)_10%,transparent),0_12px_28px_-10px_color-mix(in_oklab,var(--color-brand-600)_30%,transparent)]${motion}`
  }
  if (module.state === 'closed') {
    const face = selected
      ? 'border-solid border-ink-400 bg-paper shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-ink-500)_12%,transparent)]'
      : 'border-dashed border-roadmap-line bg-ink-50'
    return `w-[208px] border ${face}${motion}`
  }
  const face = selected
    ? 'border-brand-400 shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-brand-600)_12%,transparent),0_10px_24px_-10px_rgba(15,23,42,0.18)]'
    : 'border-ink-200 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-8px_rgba(15,23,42,0.10)] hover:border-ink-300 hover:shadow-[0_1px_2px_rgba(15,23,42,0.04),0_14px_28px_-12px_rgba(15,23,42,0.18)]'
  return `w-[208px] border bg-paper ${face}${motion}`
}

function glyphClass(module: RoadmapModule): string {
  if (module.state === 'mastered') return 'bg-emerald-600 text-paper'
  if (module.state === 'closed') return 'bg-ink-100 ring-1 ring-ink-200'
  if (module.current) return 'bg-brand-600 ring-4 ring-brand-100'
  return 'bg-paper ring-[1.5px] ring-brand-300'
}

function announcement(module: RoadmapModule): string {
  const state = module.state === 'mastered' ? 'mastered' : module.state === 'closed' ? 'closed' : 'open'
  const current = module.current ? 'current, ' : ''
  const mastery = module.state === 'closed' ? '' : `, ${masteryPercent(module)}% mastery`
  // The same reason a sighted student reads on the card: why it is locked, or that
  // a passed exercise is still needed.
  const reason = module.state === 'closed'
    ? `, ${module.closedReason}`
    : module.masteryReason ? `, ${module.masteryReason}` : ''
  return `${module.name}, ${current}${state}${mastery}${reason}.${isPhone.value ? '' : ' Drag to move.'}`
}

const thresholdPercent = computed(() => Math.round(props.masteryThreshold * 100))

// A closed module shows no mastery, so only an unlocked one reaches the bar.
function masteryPercent(module: RoadmapModule): number {
  return module.state === 'closed' ? 0 : Math.round(module.mastery * 100)
}

function highlighted(line: Connector): boolean {
  const selected = selectedId.value
  return selected !== null && (line.from === selected || line.to === selected)
}

function dragging(id: string): boolean {
  return dragPoint.value?.id === id
}

function onPointerDown(event: PointerEvent, id: string) {
  if (isPhone.value) return
  if (event.button !== 0 || !event.isPrimary || pinch || gesture) return
  const element = canvasEl.value
  const box = boxes.value[id]
  const size = cardSizes.value[id]
  if (!element || !box || !size) return
  const handle = event.currentTarget
  if (!(handle instanceof HTMLElement)) return
  swallowClick = false
  const rect = element.getBoundingClientRect()
  try {
    handle.setPointerCapture(event.pointerId)
  }
  catch {
    // The pointer can already be gone. Window listeners still follow it.
  }
  gesture = {
    id,
    pointerId: event.pointerId,
    handle,
    startX: event.clientX,
    startY: event.clientY,
    offsetX: toWorldX(event.clientX - rect.left) - box.x,
    offsetY: toWorldY(event.clientY - rect.top) - box.y,
    dragged: false,
  }
  trackPointer()
}

function onPointerMove(event: PointerEvent) {
  const active = gesture
  if (!active || event.pointerId !== active.pointerId) return
  if (!active.dragged && Math.hypot(event.clientX - active.startX, event.clientY - active.startY) < clickSlop) return
  active.dragged = true
  moveToPointer(active, event.clientX, event.clientY)
}

function onPointerUp(event: PointerEvent) {
  finishGesture(event, true)
}

function onPointerCancel(event: PointerEvent) {
  finishGesture(event, false)
}

function onLostPointerCapture(event: PointerEvent) {
  const active = gesture
  if (!active || event.pointerId !== active.pointerId) return
  if (active.dragged) commitDrag(active.id)
  swallowClick = active.dragged
  gesture = null
  stopTracking()
}

function finishGesture(event: PointerEvent, useEventPoint: boolean) {
  const active = gesture
  if (!active || event.pointerId !== active.pointerId) return
  if (active.dragged && useEventPoint) moveToPointer(active, event.clientX, event.clientY)
  if (active.dragged) commitDrag(active.id)
  swallowClick = active.dragged
  gesture = null
  stopTracking()
  try {
    if (active.handle.hasPointerCapture(event.pointerId)) active.handle.releasePointerCapture(event.pointerId)
  }
  catch {
    // Already released.
  }
}

function onClick(id: string) {
  if (swallowClick) {
    swallowClick = false
    return
  }
  selectedId.value = id
  emit('selectModule', id)
}

function onKeyDown(event: KeyboardEvent, id: string) {
  if (event.key === 'Escape') {
    selectedId.value = null
    emit('clearSelection')
    return
  }
  if (isPhone.value) return
  const step = event.shiftKey ? nudgeLeap : nudgeStep
  const vectors: Record<string, [number, number]> = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  }
  const vector = vectors[event.key]
  if (!vector) return
  event.preventDefault()
  nudge(id, vector[0], vector[1])
}

function moveToPointer(active: Gesture, clientX: number, clientY: number) {
  const element = canvasEl.value
  const limits = canvasSize.value
  const size = cardSizes.value[active.id]
  if (!element || !limits || !size) return
  const rect = element.getBoundingClientRect()
  dragPoint.value = {
    id: active.id,
    point: pointAt(toWorldX(clientX - rect.left) - active.offsetX, toWorldY(clientY - rect.top) - active.offsetY, size, limits),
  }
}

function commitDrag(id: string) {
  const limits = canvasSize.value
  const size = cardSizes.value[id]
  const box = boxes.value[id]
  dragPoint.value = null
  if (!limits || !size || !box) return
  saveModule(id, pointAt(...clearSpot(id, box), size, limits))
}

// A dropped card steps once to the nearest spot off every other card.
function clearSpot(id: string, box: Box): [number, number] {
  const others = Object.entries(settledBoxes.value)
    .filter(([other]) => other !== id)
    .map(([, other]) => other)
  const canvas = canvasSize.value
  if (!canvas) return [box.x, box.y]
  const cleared = spread([...others, box], canvas, 12, [], false).at(-1) ?? box
  return [cleared.x, cleared.y]
}

function nudge(id: string, dx: number, dy: number) {
  const limits = canvasSize.value
  const size = cardSizes.value[id]
  const box = boxes.value[id]
  if (!limits || !size || !box) return
  saveModule(id, pointAt(box.x + dx, box.y + dy, size, limits))
}

function saveModule(id: string, point: Point) {
  if (!props.positions) return
  savedArrangement.value = { ...savedArrangement.value, [id]: point }
  emit('moved', id, point)
}

function resetArrangement() {
  cancelGesture()
  resetView()
  emit('resetArrangement')
}

function cancelGesture() {
  const active = gesture
  gesture = null
  dragPoint.value = null
  swallowClick = false
  stopTracking()
  if (!active) return
  try {
    if (active.handle.hasPointerCapture(active.pointerId)) active.handle.releasePointerCapture(active.pointerId)
  }
  catch {
    // Already released.
  }
}

function toWorldX(x: number): number {
  return (x - pan.value.x) / zoom.value
}

function toWorldY(y: number): number {
  return (y - pan.value.y) / zoom.value
}

const zoomPercent = computed(() => Math.round(zoom.value * 100))
const worldStyle = computed(() => ({
  transform: `translate(${pan.value.x}px, ${pan.value.y}px) scale(${zoom.value})`,
  transformOrigin: '0 0',
}))

// The Notes panel floats over the map, so the cards never move for it. Instead
// the view slides left just far enough that the chosen card clears the panel,
// and slides back when the panel closes unless the student has moved the view.
const sliding = ref(false)
let slideTimer: ReturnType<typeof setTimeout> | undefined
let revealed: { from: Point, to: Point } | null = null

function slideTo(next: Point) {
  sliding.value = true
  pan.value = next
  clearTimeout(slideTimer)
  slideTimer = setTimeout(() => {
    sliding.value = false
  }, 300)
}

function panelBox(): Box | null {
  const canvas = canvasEl.value
  const panel = canvas?.parentElement?.querySelector('[aria-label="Mindmap panel"]')
  if (!canvas || !(panel instanceof HTMLElement)) return null
  const box = panel.getBoundingClientRect()
  if (box.width === 0 || box.height === 0) return null
  const rect = canvas.getBoundingClientRect()
  return { x: box.left - rect.left, y: box.top - rect.top, width: box.width, height: box.height }
}

function revealChosen() {
  if (!props.panelOpen || isPhone.value) return
  const target = props.selectedNoteId ? noteBoxes.value[props.selectedNoteId] : selectedId.value ? boxes.value[selectedId.value] : undefined
  const panel = panelBox()
  if (!target || !panel) return
  const gap = 24
  const left = target.x * zoom.value + pan.value.x
  const top = target.y * zoom.value + pan.value.y
  const right = left + target.width * zoom.value
  const bottom = top + target.height * zoom.value
  const covered = right > panel.x - gap && bottom > panel.y && top < panel.y + panel.height
  if (!covered) return
  // Never slide the card off the map's left edge; on a narrow map it stops there.
  const shift = Math.min(0, Math.max(panel.x - gap - right, 16 - left))
  if (shift === 0) return
  const from = revealed?.to.x === pan.value.x && revealed.to.y === pan.value.y ? revealed.from : { ...pan.value }
  const to = { x: pan.value.x + shift, y: pan.value.y }
  revealed = { from, to }
  slideTo(to)
}

watch(() => [props.panelOpen, props.selectedNoteId, selectedId.value] as const, async ([open], [wasOpen]) => {
  if (open) {
    // The panel renders on this tick; measure it on the next frame.
    await nextTick()
    requestAnimationFrame(revealChosen)
    return
  }
  if (wasOpen && revealed && pan.value.x === revealed.to.x && pan.value.y === revealed.to.y) slideTo(revealed.from)
  revealed = null
})

// Zoom keeping the point (screen pixels inside the canvas) fixed under the cursor.
function zoomTo(next: number, anchorX?: number, anchorY?: number) {
  const canvas = canvasSize.value
  const target = clamp(next, minZoom, maxZoom)
  const current = zoom.value
  if (target === current) return
  const ax = anchorX ?? (canvas ? canvas.width / 2 : 0)
  const ay = anchorY ?? (canvas ? canvas.height / 2 : 0)
  const ratio = target / current
  pan.value = { x: ax - (ax - pan.value.x) * ratio, y: ay - (ay - pan.value.y) * ratio }
  zoom.value = target
}

function resetView() {
  zoom.value = 1
  pan.value = { x: 0, y: 0 }
}

// Brings every card into view, wherever it was dragged, clear of the floating panels.
function fitAll() {
  const canvas = canvasSize.value
  if (!canvas) return
  const view = fitView(Object.values(settledBoxes.value), canvas, obstacles.value, { min: minZoom, max: 1 })
  zoom.value = view.zoom
  pan.value = view.pan
}

function onWheel(event: WheelEvent) {
  const element = canvasEl.value
  if (!element) return
  const rect = element.getBoundingClientRect()
  if (event.ctrlKey || event.metaKey) {
    zoomTo(zoom.value * Math.exp(-event.deltaY * 0.002), event.clientX - rect.left, event.clientY - rect.top)
    return
  }
  pan.value = { x: pan.value.x - event.deltaX, y: pan.value.y - event.deltaY }
}

function onCanvasKeyDown(event: KeyboardEvent) {
  if (event.target instanceof HTMLElement && event.target.closest('li')) return
  if (event.key === '+' || event.key === '=') zoomTo(zoom.value * zoomStep)
  else if (event.key === '-') zoomTo(zoom.value / zoomStep)
  else if (event.key === '0') fitAll()
  else return
  event.preventDefault()
}

function touchPair(event: TouchEvent) {
  const first = event.touches[0]
  const second = event.touches[1]
  const rect = canvasEl.value?.getBoundingClientRect()
  if (!first || !second || !rect) return null
  return {
    distance: Math.max(1, Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY)),
    midpoint: {
      x: (first.clientX + second.clientX) / 2 - rect.left,
      y: (first.clientY + second.clientY) / 2 - rect.top,
    },
  }
}

function startPinch(event: TouchEvent) {
  if (event.touches.length !== 2) return
  const pair = touchPair(event)
  if (!pair) return
  event.preventDefault()
  cancelGesture()
  cancelNoteGesture()
  stopPan()
  pinch = pair
}

function updatePinch(event: TouchEvent) {
  if (!pinch) return
  event.preventDefault()
  const next = touchPair(event)
  if (!next || event.touches.length !== 2) return
  zoomTo(zoom.value * next.distance / pinch.distance, pinch.midpoint.x, pinch.midpoint.y)
  pan.value = {
    x: pan.value.x + next.midpoint.x - pinch.midpoint.x,
    y: pan.value.y + next.midpoint.y - pinch.midpoint.y,
  }
  pinch = next
}

function endPinch(event: TouchEvent) {
  if (!pinch) return
  if (event.cancelable) event.preventDefault()
  if (event.touches.length === 0) pinch = null
  else if (event.touches.length === 2) pinch = touchPair(event)
}

function onCanvasPointerDown(event: PointerEvent) {
  if (event.button !== 0 || !event.isPrimary || pinch || gesture || panGesture) return
  const target = event.target
  if (!(target instanceof Element)) return
  const onCard = target.closest('ul[aria-label="Modules"] button')
  if (target.closest('button, h2, p') && !(isPhone.value && onCard)) return
  swallowClick = false
  panGesture = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, originX: pan.value.x, originY: pan.value.y }
  window.addEventListener('pointermove', onPanMove, true)
  window.addEventListener('pointerup', endPan, true)
  window.addEventListener('pointercancel', endPan, true)
}

function onPanMove(event: PointerEvent) {
  const active = panGesture
  if (!active || event.pointerId !== active.pointerId) return
  pan.value = { x: active.originX + event.clientX - active.startX, y: active.originY + event.clientY - active.startY }
  // A finger wobbles more than a mouse, so a phone tap allows a little drift.
  if (Math.hypot(event.clientX - active.startX, event.clientY - active.startY) >= (isPhone.value ? 10 : clickSlop)) swallowClick = true
}

interface NoteGesture {
  id: string
  pointerId: number
  handle: HTMLElement
  startX: number
  startY: number
  offsetX: number
  offsetY: number
  dragged: boolean
}

let noteGesture: NoteGesture | null = null

function onNotePointerDown(event: PointerEvent, id: string) {
  if (event.button !== 0 || !event.isPrimary || pinch || gesture || noteGesture) return
  const box = noteBoxes.value[id]
  const element = canvasEl.value
  const handle = event.currentTarget
  if (!box || !element || !(handle instanceof HTMLElement)) return
  event.stopPropagation()
  const rect = element.getBoundingClientRect()
  noteGesture = {
    id,
    pointerId: event.pointerId,
    handle,
    startX: event.clientX,
    startY: event.clientY,
    offsetX: toWorldX(event.clientX - rect.left) - box.x,
    offsetY: toWorldY(event.clientY - rect.top) - box.y,
    dragged: false,
  }
  try {
    handle.setPointerCapture(event.pointerId)
  }
  catch {
    // The pointer can already be gone.
  }
  window.addEventListener('pointermove', onNotePointerMove, true)
  window.addEventListener('pointerup', onNotePointerUp, true)
  window.addEventListener('pointercancel', onNotePointerUp, true)
}

function onNotePointerMove(event: PointerEvent) {
  const active = noteGesture
  const element = canvasEl.value
  const limits = canvasSize.value
  if (!active || !element || !limits || event.pointerId !== active.pointerId) return
  if (isPhone.value) return
  if (!active.dragged && Math.hypot(event.clientX - active.startX, event.clientY - active.startY) < clickSlop) return
  active.dragged = true
  const rect = element.getBoundingClientRect()
  noteDrag.value = {
    id: active.id,
    point: pointAt(toWorldX(event.clientX - rect.left) - active.offsetX, toWorldY(event.clientY - rect.top) - active.offsetY, noteCard, limits),
  }
}

function onNotePointerUp(event: PointerEvent) {
  const active = noteGesture
  if (!active || event.pointerId !== active.pointerId) return
  const point = noteDrag.value?.id === active.id ? noteDrag.value.point : null
  cancelNoteGesture()
  if (event.type === 'pointercancel') return
  if (active.dragged && point) emit('noteMoved', active.id, point)
  else if (!active.dragged) emit('selectNote', active.id)
}

function cancelNoteGesture() {
  const active = noteGesture
  noteGesture = null
  noteDrag.value = null
  window.removeEventListener('pointermove', onNotePointerMove, true)
  window.removeEventListener('pointerup', onNotePointerUp, true)
  window.removeEventListener('pointercancel', onNotePointerUp, true)
  if (active?.handle.hasPointerCapture(active.pointerId)) active.handle.releasePointerCapture(active.pointerId)
}

function endPan(event: PointerEvent) {
  if (event.pointerId === panGesture?.pointerId) stopPan()
}

function stopPan() {
  panGesture = null
  window.removeEventListener('pointermove', onPanMove, true)
  window.removeEventListener('pointerup', endPan, true)
  window.removeEventListener('pointercancel', endPan, true)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

function trackPointer() {
  window.addEventListener('pointermove', onPointerMove, true)
  window.addEventListener('pointerup', onPointerUp, true)
  window.addEventListener('pointercancel', onPointerCancel, true)
}

function stopTracking() {
  window.removeEventListener('pointermove', onPointerMove, true)
  window.removeEventListener('pointerup', onPointerUp, true)
  window.removeEventListener('pointercancel', onPointerCancel, true)
}

watch(() => {
  const canvas = canvasSize.value
  return canvas && props.positions && props.studentId ? sizeClassOf(canvas) : null
}, (sizeClass) => {
  if (!sizeClass || props.positions?.length) return
  try {
    const local = readLegacyArrangement(localStorage, props.studentId, sizeClass)
    if (Object.keys(local).length) emit('importLocal', local)
  }
  catch {
    // Storage can be blocked by the browser. The account arrangement still works.
  }
})

onMounted(() => {
  phoneQuery = window.matchMedia(phoneMediaQuery)
  isPhone.value = phoneQuery.matches
  phoneQuery.addEventListener('change', onPhoneChange)
  observer = new ResizeObserver(() => measure())
  if (canvasEl.value) observer.observe(canvasEl.value)
  for (const element of cardEls.values()) observer.observe(element)
  measure()
  requestAnimationFrame(measure)
})

onUnmounted(() => {
  phoneQuery?.removeEventListener('change', onPhoneChange)
  observer?.disconnect()
  clearTimeout(slideTimer)
  cancelGesture()
  cancelNoteGesture()
  stopPan()
})
</script>

<template>
  <div
    ref="canvasEl"
    class="relative z-0 row-start-1 h-full min-h-0 w-full min-w-0 touch-none overflow-hidden bg-ink-50 md:absolute md:inset-0 md:h-auto"
    role="region"
    aria-label="Mindmap canvas"
    tabindex="-1"
    @wheel.prevent="onWheel"
    @keydown="onCanvasKeyDown"
    @pointerdown="onCanvasPointerDown"
    @touchstart="startPinch"
    @touchmove="updatePinch"
    @touchend="endPinch"
    @touchcancel="endPinch"
  >
    <div
      class="pointer-events-none absolute inset-0"
      aria-hidden="true"
      style="background-image: radial-gradient(color-mix(in_oklab,var(--color-ink-400)_45%,transparent) 1px, transparent 1.2px); background-size: 24px 24px;"
    />

    <div
      ref="labelEl"
      class="absolute top-4 left-4 z-[2] flex w-72 max-w-[calc(100%-2rem)] max-md:hidden flex-col gap-2 rounded-lg border border-ink-200/80 bg-paper/90 px-4 py-3 shadow-[0px_1px_2px_0px_rgba(0,0,0,0.05)] backdrop-blur-[4px] lg:left-6"
    >
      <!-- The span truncates: a heading's global text-wrap: balance would undo it. -->
      <h2 class="text-sm font-semibold text-ink-900" :title="course">
        <span class="sr-only">Progress map: </span>
        <span class="block truncate">{{ course }}</span>
      </h2>
      <div class="flex items-center gap-2">
        <div
          class="h-1 min-w-12 flex-1 overflow-hidden rounded-full bg-ink-200"
          role="progressbar"
          aria-label="Course progress"
          :aria-valuenow="progressSummary.percent"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div
            class="h-full rounded-full bg-emerald-500 transition-[width]"
            :style="{ width: `${progressSummary.percent}%` }"
          />
        </div>
        <p class="shrink-0 text-xs text-ink-600 tabular-nums">
          {{ progressSummary.mastered }} of {{ progressSummary.total }} mastered
        </p>
      </div>
      <!-- The key to the one mark on every card that is not self-evident. -->
      <p class="flex items-center gap-2 text-xs text-ink-500">
        <span class="relative block h-1 w-4 rounded-full bg-ink-200" aria-hidden="true">
          <span class="absolute -inset-y-1 left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-ink-700" />
        </span>
        Mastered at {{ thresholdPercent }}%
      </p>
    </div>

    <div
      class="absolute inset-0"
      :class="sliding ? 'motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out' : ''"
      :style="worldStyle"
    >
    <svg
      v-if="placed"
      class="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
      role="img"
      aria-label="Module connectors"
    >
      <path
        v-for="line in lines"
        :key="`${line.from}-${line.to}`"
        :d="line.path"
        fill="none"
        :style="lineStyle(line)"
        stroke-linecap="round"
      />
    </svg>

    <ul
      class="absolute inset-0"
      aria-label="Modules"
    >
      <li
        v-for="(module, index) in modules"
        :key="module.id"
        :ref="(element) => bindCard(module.id, element)"
        class="absolute top-0 left-0 rounded-xl"
        :class="[cardClass(module), dragging(module.id) ? 'z-[3]' : 'z-[1]']"
        :style="placement(module.id)"
        :aria-current="module.current ? 'true' : undefined"
      >
        <button
          type="button"
          class="block w-full rounded-xl p-4 text-left touch-none select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-900"
          :class="dragging(module.id) ? 'cursor-grabbing' : 'cursor-pointer'"
          :aria-pressed="selectedId === module.id"
          :aria-busy="pendingModuleId === module.id || selectingModuleId === module.id ? true : undefined"
          :aria-label="announcement(module)"
          @pointerenter="onHover($event, module)"
          @pointerdown="onPointerDown($event, module.id)"
          @lostpointercapture="onLostPointerCapture"
          @dragstart.prevent
          @click="onClick(module.id)"
          @keydown="onKeyDown($event, module.id)"
        >
          <span class="flex items-center justify-between gap-3">
            <span class="flex items-center gap-2">
              <span
                class="flex size-5 shrink-0 items-center justify-center rounded-full"
                :class="glyphClass(module)"
                aria-hidden="true"
              >
                <svg
                  v-if="module.state === 'mastered'"
                  viewBox="0 0 24 24"
                  class="size-3.5"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="3"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                ><path d="m5 12 5 5 9-10" /></svg>
                <img
                  v-else-if="module.state === 'closed'"
                  src="/roadmap-canvas-lock.svg"
                  alt=""
                  width="10"
                  height="10"
                  draggable="false"
                  class="opacity-70"
                >
                <span
                  v-else-if="module.current"
                  class="size-1.5 rounded-full bg-paper"
                />
              </span>
              <span class="font-mono text-xs text-ink-400 tabular-nums">
                {{ String(index + 1).padStart(2, '0') }}
              </span>
            </span>
            <span
              v-if="module.current"
              class="rounded-full bg-brand-50 px-2 text-xs/5 font-medium text-brand-700"
            >Current</span>
          </span>
          <span
            class="mt-2 block text-pretty"
            :class="module.current
              ? 'text-base/6 font-semibold text-ink-900'
              : module.state === 'closed'
                ? 'text-sm/5 font-medium text-ink-600'
                : 'text-sm/5 font-semibold text-ink-800'"
          >{{ module.name }}</span>
          <span
            v-if="module.state === 'closed'"
            class="mt-1 block text-pretty text-xs text-ink-600"
          >{{ module.closedReason }}</span>

          <span
            v-if="module.state !== 'closed'"
            class="mt-3 flex items-center gap-2"
          >
            <span
              class="relative h-1 min-w-0 flex-1 rounded-full bg-ink-200"
              aria-hidden="true"
            >
              <span
                class="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500 ease-out"
                :class="module.state === 'mastered' ? 'bg-emerald-500' : 'bg-brand-600'"
                :style="{ width: `${masteryPercent(module)}%` }"
              />
              <span
                class="absolute -inset-y-1 w-0.5 rounded-full bg-ink-700"
                :style="{ left: `${thresholdPercent}%` }"
              />
            </span>
            <span class="shrink-0 text-xs text-ink-600 tabular-nums">
              {{ masteryPercent(module) }}%
            </span>
          </span>
          <span
            v-if="module.state !== 'closed' && module.masteryReason"
            class="mt-2 block text-pretty text-xs text-ink-600"
          >{{ module.masteryReason }}</span>
        </button>
      </li>
    </ul>
    <svg
      v-if="noteLines.length > 0"
      class="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
      role="img"
      aria-label="Note links"
    >
      <path
        v-for="line in noteLines"
        :key="line.id"
        :d="line.path"
        fill="none"
        :stroke="line.stroke"
        stroke-linecap="round"
        stroke-width="1.5"
      />
    </svg>
    <ul v-if="(notes?.length ?? 0) > 0" class="pointer-events-none absolute inset-0" aria-label="Notes on the map">
      <li
        v-for="note in notes ?? []"
        :key="note.id"
        class="pointer-events-auto absolute top-0 left-0 overflow-hidden rounded-xl border"
        :class="[noteSurface[note.colour] ?? noteSurface.brand, selectedNoteId === note.id ? 'z-[3] ring-2 ring-ink-800' : 'z-[1]']"
        :style="notePlacement(note.id)"
      >
        <button
          type="button"
          class="flex h-full w-full flex-col px-3 py-2 text-left touch-none select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-900"
          :class="noteDrag?.id === note.id ? 'cursor-grabbing' : 'cursor-grab'"
          :aria-label="`${note.title}, linked to ${note.moduleName}`"
          :aria-pressed="selectedNoteId === note.id"
          @pointerdown="onNotePointerDown($event, note.id)"
          @dragstart.prevent
        >
          <span class="truncate text-sm font-semibold text-ink-900">{{ note.title }}</span>
          <span class="mt-1 truncate text-xs text-ink-600">{{ note.moduleName }}</span>
        </button>
      </li>
    </ul>
    </div>

    <p v-if="saveError" role="alert" class="absolute right-4 bottom-28 left-4 z-[2] rounded-lg bg-paper p-2 text-sm text-ink-700 lg:right-auto">
      {{ saveError }}
    </p>
    <!-- Bottom centre, with 44 px hit areas on every screen size. -->
    <div
      ref="footerEl"
      class="absolute bottom-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.5rem))] left-1/2 z-[2] flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2"
      role="toolbar"
      aria-label="Canvas controls"
    >
      <button
        v-if="isPhone"
        type="button"
        class="flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium whitespace-nowrap text-on-accent shadow-md hover:bg-accent-hover active:translate-y-px focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-900"
        @click="centreOnCurrent"
      >
        <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3.5" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>
        {{ modules.some(module => module.current) ? 'Current module' : 'First module' }}
      </button>
      <button
        v-else
        type="button"
        class="min-h-11 shrink-0 cursor-pointer rounded-lg border border-ink-200/80 bg-paper/90 px-4 text-sm font-medium whitespace-nowrap text-ink-700 shadow-[0px_1px_2px_0px_rgba(0,0,0,0.05)] backdrop-blur-[4px] transition-[background-color,color,translate] duration-150 hover:bg-paper hover:text-ink-900 active:translate-y-px focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-900"
        :disabled="!positions"
        @click="resetArrangement"
      >
        Reset arrangement
      </button>
      <div
        class="flex shrink-0 items-center rounded-lg border border-ink-200/80 bg-paper/90 shadow-[0px_1px_2px_0px_rgba(0,0,0,0.05)] backdrop-blur-[4px]"
        role="group"
        aria-label="Zoom"
      >
        <button
          type="button"
          class="min-h-11 min-w-11 cursor-pointer rounded-l-lg text-lg text-ink-700 transition-colors duration-150 hover:bg-paper hover:text-ink-900 active:bg-ink-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink-900 disabled:cursor-default disabled:opacity-40"
          aria-label="Zoom out"
          :disabled="zoom <= minZoom"
          @click="zoomTo(zoom / zoomStep)"
        >
          −
        </button>
        <button
          type="button"
          class="min-h-11 min-w-14 cursor-pointer px-1 font-mono text-xs text-ink-600 tabular-nums hover:bg-paper focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink-900"
          aria-label="Fit all modules"
          title="Fit all modules"
          @click="fitAll"
        >
          {{ zoomPercent }}%
        </button>
        <button
          type="button"
          class="min-h-11 min-w-11 cursor-pointer rounded-r-lg text-lg text-ink-700 transition-colors duration-150 hover:bg-paper hover:text-ink-900 active:bg-ink-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink-900 disabled:cursor-default disabled:opacity-40"
          aria-label="Zoom in"
          :disabled="zoom >= maxZoom"
          @click="zoomTo(zoom * zoomStep)"
        >
          +
        </button>
      </div>
    </div>
  </div>
</template>
